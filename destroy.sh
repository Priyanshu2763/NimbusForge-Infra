#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Tear down AWS resources tracked in terraform/ (same remote state as deploy.sh).
#
# Order matters:
#   1) terraform apply with create_route53_app_record=false — removes the app Route53
#      alias from state without looking up data.aws_lb (the ingress NLB must not be
#      required for this step; avoids "Search returned 0 results" if Helm/NLB is gone).
#   2) Helm uninstall (optional) — drops the NLB so destroy is not blocked on ELB.
#   3) terraform destroy with create_route53_app_record=false — same var so
#      data.aws_lb is never evaluated (count=0).
#
# Does NOT:
#   - Delete the S3 state bucket or DynamoDB lock table (terraform/bootstrap-backend).
#
# Prerequisites: AWS credentials, terraform (>= 1.5), aws CLI v2.
# For Helm pre-cleanup (default): helm, kubectl.
#
# Environment:
#   TF_DIR                 — terraform directory (default: ./terraform)
#   DESTROY_CONFIRM        — must be `yes` to run (unless you pass --yes)
#   DESTROY_SKIP_HELM      — if 1, skip Helm uninstall (not recommended if NLB exists)
#   HELM_APP_RELEASE       — default express-api (must match deploy.sh)
#   HELM_INGRESS_RELEASE   — default ingress-nginx (must match deploy.sh)
#
# Usage:
#   DESTROY_CONFIRM=yes ./destroy.sh
#   ./destroy.sh --yes
# -----------------------------------------------------------------------------

set -euo pipefail

ROOT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TF_DIR=${TF_DIR:-"$ROOT_DIR/terraform"}
HELM_APP_RELEASE=${HELM_APP_RELEASE:-express-api}
HELM_INGRESS_RELEASE=${HELM_INGRESS_RELEASE:-ingress-nginx}

log() { printf '%s\n' "$*"; }
warn() { printf 'WARN: %s\n' "$*" >&2; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

require_cmd() {
  command -v "$1" &>/dev/null || die "missing required command: $1"
}

# Uninstall app then ingress controller so the NLB (and ACM attachment) is released before destroy.
destroy_helm_releases() {
  if [[ "${DESTROY_SKIP_HELM:-0}" == "1" ]]; then
    log "=== Skipping Helm uninstall (DESTROY_SKIP_HELM=1) ==="
    return 0
  fi

  require_cmd kubectl
  require_cmd helm

  local region cluster
  region=$(terraform -chdir="$TF_DIR" output -raw aws_region 2>/dev/null) || true
  cluster=$(terraform -chdir="$TF_DIR" output -raw eks_cluster_name 2>/dev/null) || true
  if [[ -z "${region:-}" || -z "${cluster:-}" ]]; then
    log "=== Skipping Helm uninstall (Terraform outputs aws_region / eks_cluster_name missing) ==="
    return 0
  fi

  log "=== Helm: release AWS load balancer (uninstall releases; same as deploy.sh) ==="
  export AWS_REGION="$region" AWS_DEFAULT_REGION="$region"
  if ! aws eks update-kubeconfig --region "$region" --name "$cluster" &>/dev/null; then
    warn "Could not update kubeconfig; skip Helm uninstall (cluster may already be deleted)."
    return 0
  fi
  if ! kubectl cluster-info &>/dev/null; then
    warn "kubectl cannot reach the API; skip Helm uninstall."
    return 0
  fi

  if helm -n apps status "$HELM_APP_RELEASE" &>/dev/null; then
    log "helm uninstall $HELM_APP_RELEASE -n apps (wait up to 15m)..."
    helm uninstall "$HELM_APP_RELEASE" -n apps --wait --timeout 15m \
      || warn "app Helm uninstall failed or timed out; continuing to ingress / Terraform."
  else
    log "No release $HELM_APP_RELEASE in apps (skip)."
  fi

  if helm -n ingress-nginx status "$HELM_INGRESS_RELEASE" &>/dev/null; then
    log "helm uninstall $HELM_INGRESS_RELEASE -n ingress-nginx (drops NLB; wait up to 15m)..."
    helm uninstall "$HELM_INGRESS_RELEASE" -n ingress-nginx --wait --timeout 15m \
      || warn "ingress Helm uninstall failed or timed out; Terraform destroy may wait on the NLB."
  else
    log "No release $HELM_INGRESS_RELEASE in ingress-nginx (skip)."
  fi

  log "Helm uninstall done. AWS may still need a few minutes to fully delete the NLB; Terraform destroy will retry as needed."
}

main() {
  local confirm_arg=false
  for a in "$@"; do
    [[ "$a" == "--yes" ]] && confirm_arg=true
  done

  if [[ "${DESTROY_CONFIRM:-}" != "yes" && "$confirm_arg" != true ]]; then
    die "Refusing to destroy: this removes all resources in Terraform state for $TF_DIR. Set DESTROY_CONFIRM=yes or pass --yes."
  fi

  require_cmd aws
  require_cmd terraform

  aws sts get-caller-identity &>/dev/null || die "AWS credentials not usable; configure AWS CLI."

  [[ -d "$TF_DIR" ]] || die "Terraform directory not found: $TF_DIR"
  [[ -f "$TF_DIR/backend.tf" ]] || die "Expected backend.tf in $TF_DIR (remote state)."

  log "=== Terraform init (remote backend) ==="
  terraform -chdir="$TF_DIR" init -input=false -migrate-state

  # Drop app DNS + data.aws_lb from config so refresh/destroy never needs the ingress NLB.
  log "=== Terraform apply: create_route53_app_record=false (drop app alias; safe if NLB already gone) ==="
  TF_VAR_create_route53_app_record=false terraform -chdir="$TF_DIR" apply -auto-approve -input=false

  destroy_helm_releases

  log "=== Terraform destroy (all resources in this state) ==="
  TF_VAR_create_route53_app_record=false terraform -chdir="$TF_DIR" destroy -auto-approve -input=false

  log "Done. Remote state object should now reflect an empty stack."
  log "Note: S3 bucket ai-hackathon-terraform and DynamoDB lock table were not removed (bootstrap-backend)."
}

main "$@"
