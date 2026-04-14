#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# One-shot deploy: Terraform (staged for Route53/LB), ECR build/push, kubeconfig,
# ingress-nginx (with ACM from Terraform when present), Helm app to EKS.
#
# Prerequisites (standard AWS tooling):
#   - AWS credentials (env, profile, or SSO session) with EKS, ECR, Terraform rights
#   - docker, terraform (>= 1.5), helm (>= 3), kubectl, aws CLI v2
#
# Optional environment:
#   AWS_REGION / AWS_PROFILE / AWS_DEFAULT_REGION
#   IMAGE_TAG              — image tag (default: short git SHA or timestamp)
#   TF_DIR                 — terraform directory (default: ./terraform)
#   HELM_APP_RELEASE       — Helm release name (default: express-api)
#   HELM_INGRESS_RELEASE   — Helm release name (default: ingress-nginx)
#   DEPLOY_SKIP_TERRAFORM  — if 1, skip all terraform (image push + helm only)
#   DEPLOY_SKIP_INGRESS    — if 1, skip ingress-nginx install (you must manage LB/DNS yourself)
#   DEPLOY_INGRESS_SSL_REDIRECT — 1/0 for app chart ingress.sslRedirect (default: 1)
#   DEPLOY_SKIP_STATE_BOOTSTRAP — if 1, do not auto-create S3/DynamoDB state backend (see terraform/bootstrap-backend)
#   DEPLOY_SKIP_IAM_IMPORT      — if 1, skip auto-import of pre-existing EKS IAM roles into state
#   ECR_REPOSITORY_URL          — full image repo URL without tag (optional; default: <account>.dkr.ecr.<region>.amazonaws.com/<name>)
#   ECR_REPOSITORY_NAME         — repo name only when not using ECR_REPOSITORY_URL (default: <project>-<environment>-express-api from tfvars)
#
# ECR is not Terraform-managed. Create the repository in AWS yourself (same name as default above, or set ECR_*).
# One-time migration if state still has the old resource: terraform -chdir=terraform state rm aws_ecr_repository.app
# -----------------------------------------------------------------------------

set -euo pipefail

# Must match terraform/backend.tf (state is pinned to this region even if EKS uses another).
STATE_BACKEND_BUCKET="ai-hackathon-terraform"
STATE_BACKEND_TABLE="ai-hackathon-terraform-locks"
STATE_BACKEND_REGION="us-east-1"
DEPLOY_SKIP_STATE_BOOTSTRAP=${DEPLOY_SKIP_STATE_BOOTSTRAP:-0}
DEPLOY_SKIP_IAM_IMPORT=${DEPLOY_SKIP_IAM_IMPORT:-0}

ROOT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TF_DIR=${TF_DIR:-"$ROOT_DIR/terraform"}
APP_DIR="$ROOT_DIR/app"
HELM_APP="$ROOT_DIR/helm/app"
HELM_INGRESS="$ROOT_DIR/helm/ingress-nginx"
HELM_APP_RELEASE=${HELM_APP_RELEASE:-express-api}
HELM_INGRESS_RELEASE=${HELM_INGRESS_RELEASE:-ingress-nginx}
DEPLOY_SKIP_TERRAFORM=${DEPLOY_SKIP_TERRAFORM:-0}
DEPLOY_SKIP_INGRESS=${DEPLOY_SKIP_INGRESS:-0}
DEPLOY_INGRESS_SSL_REDIRECT=${DEPLOY_INGRESS_SSL_REDIRECT:-1}

log() { printf '%s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

require_cmd() {
  command -v "$1" &>/dev/null || die "missing required command: $1"
}

# Read a string output (use -raw; JSON -json shape changed in Terraform 1.x).
tf_scalar() {
  local key=$1
  local out
  out=$(terraform -chdir="$TF_DIR" output -raw "$key" 2>/dev/null) || return 1
  [[ -n "$out" ]] || return 1
  printf '%s' "$out"
}

# Optional string output (empty if missing / null).
tf_scalar_optional() {
  local key=$1
  local out
  out=$(terraform -chdir="$TF_DIR" output -raw "$key" 2>/dev/null) || return 0
  [[ -n "$out" && "$out" != "null" ]] && printf '%s' "$out"
  return 0
}

# Return the name of the ingress-nginx controller LoadBalancer Service (not the admission webhook).
ingress_controller_lb_service() {
  local ns=$1
  kubectl get svc -n "$ns" -o json 2>/dev/null | python3 -c '
import json, sys
items = json.load(sys.stdin).get("items", [])
for it in items:
    meta = it.get("metadata", {})
    name = meta.get("name", "")
    if it.get("spec", {}).get("type") != "LoadBalancer":
        continue
    if "admission" in name:
        continue
    if "controller" not in name:
        continue
    print(name, end="")
    sys.exit(0)
sys.exit(1)
'
}

# Create S3 bucket + DynamoDB lock table if missing (idempotent when already provisioned).
ensure_remote_state_backend() {
  [[ "$DEPLOY_SKIP_STATE_BOOTSTRAP" == "1" ]] && return 0
  [[ -d "$TF_DIR/bootstrap-backend" ]] || return 0

  if aws s3api head-bucket --bucket "$STATE_BACKEND_BUCKET" 2>/dev/null \
    && aws dynamodb describe-table --table-name "$STATE_BACKEND_TABLE" --region "$STATE_BACKEND_REGION" &>/dev/null; then
    return 0
  fi

  log "=== Terraform bootstrap-backend (S3 state bucket + DynamoDB locking) ==="
  local bucket_bootstrap_arg
  if aws s3api head-bucket --bucket "$STATE_BACKEND_BUCKET" 2>/dev/null; then
    bucket_bootstrap_arg=(-var='create_state_bucket=false')
    log "S3 bucket already exists; skipping bucket creation (DynamoDB / bucket policy still applied)."
  else
    bucket_bootstrap_arg=(-var='create_state_bucket=true')
  fi
  terraform -chdir="$TF_DIR/bootstrap-backend" init -input=false
  terraform -chdir="$TF_DIR/bootstrap-backend" apply -auto-approve -input=false "${bucket_bootstrap_arg[@]}"
}

# Same as Terraform local.name_prefix: var.project + "-" + var.environment (do not rely on `terraform console` — broken on macOS without newline / some TTYs).
# ECR is not managed by Terraform; create the repo yourself (or use an existing one). URL matches old Terraform naming by default.
resolve_ecr_url() {
  local region acct prefix repo
  if [[ -n "${ECR_REPOSITORY_URL:-}" ]]; then
    printf '%s' "$ECR_REPOSITORY_URL"
    return 0
  fi
  region=$(terraform -chdir="$TF_DIR" output -raw aws_region 2>/dev/null) || return 1
  [[ -n "$region" ]] || return 1
  acct=$(aws sts get-caller-identity --query Account --output text --region "$region") || return 1
  [[ -n "$acct" ]] || return 1
  if [[ -n "${ECR_REPOSITORY_NAME:-}" ]]; then
    repo=$ECR_REPOSITORY_NAME
  else
    prefix=$(terraform_eks_name_prefix)
    repo="${prefix}-express-api"
  fi
  printf '%s.dkr.ecr.%s.amazonaws.com/%s' "$acct" "$region" "$repo"
}

terraform_eks_name_prefix() {
  TF_DIR="$TF_DIR" python3 <<'PY'
import os, re, pathlib
tf_dir = pathlib.Path(os.environ["TF_DIR"])
defaults = {"project": "eks-track", "environment": "dev"}
text = ""
for name in ("terraform.tfvars", "terraform.tfvars.json"):
    p = tf_dir / name
    if p.exists():
        text = p.read_text(encoding="utf-8", errors="replace")
        break
vals = dict(defaults)
for key in ("project", "environment"):
    ev = os.environ.get(f"TF_VAR_{key}")
    if ev:
        vals[key] = ev
        continue
    m = re.search(rf"^\s*{re.escape(key)}\s*=\s*\"([^\"]*)\"", text, re.MULTILINE)
    if m:
        vals[key] = m.group(1)
    else:
        m = re.search(rf"^\s*{re.escape(key)}\s*=\s*(\S+)", text, re.MULTILINE)
        if m:
            vals[key] = m.group(1).strip().strip('"').strip("'")
print(f"{vals['project']}-{vals['environment']}", end="")
PY
}

# If IAM roles already exist in AWS but are missing from state (new backend / drift), adopt them.
# Does not delete or replace roles in AWS — only terraform import (safe for shared/live accounts).
terraform_import_preexisting_eks_iam_roles() {
  [[ "$DEPLOY_SKIP_IAM_IMPORT" == "1" ]] && return 0
  local prefix
  prefix=$(terraform_eks_name_prefix)
  if [[ -z "$prefix" ]]; then
    prefix=$(echo 'local.name_prefix' | terraform -chdir="$TF_DIR" console -input=false 2>/dev/null | tr -d '\r\n"' || true)
  fi
  if [[ -z "$prefix" ]]; then
    log "WARN: could not resolve name_prefix for EKS IAM import; set project/environment in terraform.tfvars"
    return 0
  fi
  log "Checking pre-existing EKS IAM roles (name_prefix=$prefix)..."

  import_one() {
    local addr=$1 role_name=$2
    if terraform -chdir="$TF_DIR" state list 2>/dev/null | grep -qxF "$addr"; then
      return 0
    fi
    if ! aws iam get-role --role-name "$role_name" &>/dev/null; then
      return 0
    fi
    log "Importing existing IAM role into Terraform state: $addr ($role_name)"
    terraform -chdir="$TF_DIR" import -input=false "$addr" "$role_name"
  }

  import_one "module.eks.aws_iam_role.cluster" "${prefix}-eks-cluster-role"
  import_one "module.eks.aws_iam_role.node" "${prefix}-eks-node-role"

  # If policies are already attached in AWS, import attachments so apply does not try to re-attach.
  import_attachment() {
    local addr=$1 role_name=$2 policy_arn=$3
    if terraform -chdir="$TF_DIR" state list 2>/dev/null | grep -qxF "$addr"; then
      return 0
    fi
    local _cnt
    _cnt=$(aws iam list-attached-role-policies --role-name "$role_name" --query 'AttachedPolicies[].PolicyArn' --output text 2>/dev/null | tr '\t' '\n' | grep -cxF "$policy_arn" || true)
    [[ "${_cnt:-0}" -ge 1 ]] || return 0
    log "Importing IAM policy attachment: $addr"
    terraform -chdir="$TF_DIR" import -input=false "$addr" "${role_name}/${policy_arn}"
  }

  local p_aws="arn:aws:iam::aws:policy"
  import_attachment "module.eks.aws_iam_role_policy_attachment.cluster_amazon_eks_cluster_policy" "${prefix}-eks-cluster-role" "${p_aws}/AmazonEKSClusterPolicy"
  import_attachment "module.eks.aws_iam_role_policy_attachment.node_worker" "${prefix}-eks-node-role" "${p_aws}/AmazonEKSWorkerNodePolicy"
  import_attachment "module.eks.aws_iam_role_policy_attachment.node_cni" "${prefix}-eks-node-role" "${p_aws}/AmazonEKS_CNI_Policy"
  import_attachment "module.eks.aws_iam_role_policy_attachment.node_ecr" "${prefix}-eks-node-role" "${p_aws}/AmazonEC2ContainerRegistryReadOnly"
}

wait_for_ingress_lb_hostname() {
  local ns=$1
  local i svc host
  log "Waiting for LoadBalancer hostname in namespace $ns (up to ~15m)..."
  for i in $(seq 1 90); do
    svc=$(ingress_controller_lb_service "$ns" || true)
    if [[ -n "$svc" ]]; then
      host=$(kubectl get svc -n "$ns" "$svc" -o jsonpath='{.status.loadBalancer.ingress[0].hostname}' 2>/dev/null || true)
      if [[ -n "$host" ]]; then
        log "LoadBalancer hostname: $host ($svc)"
        return 0
      fi
    fi
    sleep 10
  done
  die "Timed out waiting for ingress controller LoadBalancer hostname in $ns"
}

main() {
  require_cmd aws
  require_cmd docker
  require_cmd terraform
  require_cmd helm
  require_cmd kubectl
  require_cmd python3

  aws sts get-caller-identity &>/dev/null || die "AWS credentials not usable; configure AWS CLI (e.g. aws login / export keys / profile)."

  [[ -d "$TF_DIR" ]] || die "Terraform directory not found: $TF_DIR"
  [[ -f "$APP_DIR/Dockerfile" ]] || die "Dockerfile not found under $APP_DIR"
  [[ -f "$HELM_APP/Chart.yaml" ]] || die "Helm app chart missing: $HELM_APP"

  # Global (not local): macOS Bash 3.2 tears down locals before EXIT traps run, which breaks rm on $acm_values.
  acm_values=$(mktemp)
  trap 'rm -f "${acm_values:-}"' EXIT

  local ecr_url region cluster acm_arn image_tag registry_host ingress_extra_vals
  ingress_extra_vals=()

  if [[ "$DEPLOY_SKIP_TERRAFORM" != "1" ]]; then
    ensure_remote_state_backend
    log "=== Terraform init (remote backend) ==="
    terraform -chdir="$TF_DIR" init -input=false -migrate-state

    terraform_import_preexisting_eks_iam_roles

    # Staged apply: avoid Route53→LB data source until ingress-nginx has created the NLB.
    log "=== Terraform apply (phase 1: create_route53_app_record=false) ==="
    terraform -chdir="$TF_DIR" apply -auto-approve -input=false -var=create_route53_app_record=false

    region=$(tf_scalar aws_region) || die "could not read terraform output aws_region"
    ecr_url=$(resolve_ecr_url) || die "could not resolve ECR URL (set ECR_REPOSITORY_URL or ensure aws_region output and ECR repo exist)"
    cluster=$(tf_scalar eks_cluster_name) || die "could not read terraform output eks_cluster_name"

    export AWS_REGION="$region"
    export AWS_DEFAULT_REGION="$region"
  else
    log "=== Skipping Terraform (DEPLOY_SKIP_TERRAFORM=1); reading existing outputs ==="
    ensure_remote_state_backend
    terraform -chdir="$TF_DIR" init -input=false -migrate-state
    terraform_import_preexisting_eks_iam_roles
    region=$(tf_scalar aws_region) || die "could not read terraform output aws_region (run terraform apply first)"
    ecr_url=$(resolve_ecr_url) || die "could not resolve ECR URL (set ECR_REPOSITORY_URL or run terraform apply for aws_region output)"
    cluster=$(tf_scalar eks_cluster_name) || die "could not read terraform output eks_cluster_name"
    export AWS_REGION="$region"
    export AWS_DEFAULT_REGION="$region"
  fi

  acm_arn=$(tf_scalar_optional acm_wildcard_certificate_arn)

  [[ -n "$region" && -n "$cluster" ]] || die "empty region or cluster name after terraform (region='$region' cluster='$cluster'); check terraform output -raw"

  log "=== kubeconfig ($cluster @ $region) ==="
  aws eks update-kubeconfig --region "$region" --name "$cluster"

  log "=== Docker login (ECR) ==="
  registry_host=${ecr_url%%/*}
  aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "$registry_host"

  image_tag=${IMAGE_TAG:-}
  if [[ -z "$image_tag" ]]; then
    if git -C "$ROOT_DIR" rev-parse --short HEAD &>/dev/null; then
      image_tag=$(git -C "$ROOT_DIR" rev-parse --short HEAD)
    else
      image_tag="dev-$(date +%s)"
    fi
  fi

  log "=== Docker build ($ecr_url:$image_tag) ==="
  if docker buildx version &>/dev/null; then
    DOCKER_BUILDKIT=1 docker buildx build --platform linux/amd64 --load -t "$ecr_url:$image_tag" "$APP_DIR"
  else
    docker build -t "$ecr_url:$image_tag" "$APP_DIR"
  fi

  log "=== Docker push ==="
  docker push "$ecr_url:$image_tag"

  if [[ "$DEPLOY_SKIP_INGRESS" != "1" ]]; then
    log "=== Helm: ingress-nginx (dependency build) ==="
    helm dependency update "$HELM_INGRESS"

    if [[ -n "$acm_arn" ]]; then
      # NLB terminates TLS with ACM; decrypted traffic must hit the controller's HTTP port, not 443.
      cat >"$acm_values" <<EOF
ingress-nginx:
  controller:
    service:
      targetPorts:
        https: http
      annotations:
        service.beta.kubernetes.io/aws-load-balancer-type: "nlb"
        service.beta.kubernetes.io/aws-load-balancer-backend-protocol: "http"
        service.beta.kubernetes.io/aws-load-balancer-ssl-ports: "https"
        service.beta.kubernetes.io/aws-load-balancer-ssl-cert: "$acm_arn"
EOF
      ingress_extra_vals=(-f "$acm_values")
      log "ACM certificate ARN applied to ingress-nginx Service annotations."
    fi

    log "=== Helm upgrade: $HELM_INGRESS_RELEASE ==="
    helm upgrade --install "$HELM_INGRESS_RELEASE" "$HELM_INGRESS" \
      --namespace ingress-nginx \
      --create-namespace \
      -f "$HELM_INGRESS/values.yaml" \
      "${ingress_extra_vals[@]}" \
      --wait --timeout 15m

    wait_for_ingress_lb_hostname ingress-nginx
  else
    log "=== Skipping ingress-nginx (DEPLOY_SKIP_INGRESS=1) ==="
  fi

  if [[ "$DEPLOY_SKIP_TERRAFORM" != "1" ]]; then
    log "=== Terraform apply (phase 2: full configuration, e.g. Route53 app record) ==="
    terraform -chdir="$TF_DIR" apply -auto-approve -input=false
  fi

  log "=== Helm upgrade: $HELM_APP_RELEASE (namespace apps) ==="
  helm upgrade --install "$HELM_APP_RELEASE" "$HELM_APP" \
    --namespace apps \
    --create-namespace \
    --set "image.repository=$ecr_url" \
    --set "image.tag=$image_tag" \
    --set image.pullPolicy=Always \
    --set ingress.enabled=true \
    --set "ingress.sslRedirect=$([[ "$DEPLOY_INGRESS_SSL_REDIRECT" == "1" ]] && echo true || echo false)"

  log "=== Rollout status ==="
  kubectl wait --for=condition=available \
    -n apps deployment \
    -l "app.kubernetes.io/instance=$HELM_APP_RELEASE" \
    --timeout=300s

  log "Done. Image: $ecr_url:$image_tag"
}

main "$@"
