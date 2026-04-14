#!/usr/bin/env bash
# Import pre-existing EKS IAM roles into Terraform state when AWS already has them
# (e.g. new remote state after a partial apply). Safe: does not delete roles.
#
# Usage: ./scripts/import-eks-iam-if-exist.sh [path/to/terraform/dir]
set -euo pipefail

ROOT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
TF_DIR=${1:-"$ROOT_DIR/terraform"}

[[ -d "$TF_DIR" ]] || { echo "ERROR: not a directory: $TF_DIR" >&2; exit 1; }

terraform -chdir="$TF_DIR" init -input=false -migrate-state

prefix=$(TF_DIR="$TF_DIR" python3 <<'PY'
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
)

if [[ -z "$prefix" ]]; then
  prefix=$(echo 'local.name_prefix' | terraform -chdir="$TF_DIR" console -input=false 2>/dev/null | tr -d '\r\n"') || true
fi
if [[ -z "$prefix" ]]; then
  echo "ERROR: could not resolve name_prefix (add project/environment to terraform/terraform.tfvars)." >&2
  exit 1
fi
echo "Using name_prefix=$prefix"

import_role() {
  local addr=$1 role_name=$2
  if terraform -chdir="$TF_DIR" state list 2>/dev/null | grep -qxF "$addr"; then
    echo "State already has $addr — skip"
    return 0
  fi
  if ! aws iam get-role --role-name "$role_name" &>/dev/null; then
    echo "No existing AWS role $role_name — skip import for $addr"
    return 0
  fi
  echo "Importing $addr <= $role_name"
  terraform -chdir="$TF_DIR" import -input=false "$addr" "$role_name"
}

import_attachment() {
  local addr=$1 role_name=$2 policy_arn=$3
  if terraform -chdir="$TF_DIR" state list 2>/dev/null | grep -qxF "$addr"; then
    echo "State already has $addr — skip"
    return 0
  fi
  local _cnt
  _cnt=$(aws iam list-attached-role-policies --role-name "$role_name" --query 'AttachedPolicies[].PolicyArn' --output text 2>/dev/null | tr '\t' '\n' | grep -cxF "$policy_arn" || true)
  if [[ "${_cnt:-0}" -lt 1 ]]; then
    echo "No attachment $addr — skip"
    return 0
  fi
  echo "Importing $addr"
  terraform -chdir="$TF_DIR" import -input=false "$addr" "${role_name}/${policy_arn}"
}

p_aws="arn:aws:iam::aws:policy"
import_role "module.eks.aws_iam_role.cluster" "${prefix}-eks-cluster-role"
import_role "module.eks.aws_iam_role.node" "${prefix}-eks-node-role"
import_attachment "module.eks.aws_iam_role_policy_attachment.cluster_amazon_eks_cluster_policy" "${prefix}-eks-cluster-role" "${p_aws}/AmazonEKSClusterPolicy"
import_attachment "module.eks.aws_iam_role_policy_attachment.node_worker" "${prefix}-eks-node-role" "${p_aws}/AmazonEKSWorkerNodePolicy"
import_attachment "module.eks.aws_iam_role_policy_attachment.node_cni" "${prefix}-eks-node-role" "${p_aws}/AmazonEKS_CNI_Policy"
import_attachment "module.eks.aws_iam_role_policy_attachment.node_ecr" "${prefix}-eks-node-role" "${p_aws}/AmazonEC2ContainerRegistryReadOnly"

echo "Done. Run: terraform -chdir=\"$TF_DIR\" plan"
