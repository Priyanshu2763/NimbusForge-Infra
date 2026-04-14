# Terraform ECS Infra (Hackathon Stack)

This repository deploys a containerized Node.js app on AWS using Terraform + EKS + Helm.

## What This Infra Creates (Short Overview)

- **Networking:** VPC, 3 public subnets, 3 private subnets, internet gateway, NAT gateway, routes.
- **Compute:** EKS cluster and managed node group.
- **Access:** IAM roles for EKS control plane and worker nodes, plus optional EKS access entries for CI users/roles.
- **Ingress + TLS + DNS:** ingress-nginx on AWS NLB, ACM wildcard certificate, and Route53 app alias record.
- **State backend:** S3 + DynamoDB lock table via `terraform/bootstrap-backend`.
- **App delivery:** Docker image pushed to ECR, then deployed with Helm chart in `helm/app`.

## Repository Structure

- `terraform/` - main infrastructure code
- `terraform/bootstrap-backend/` - one-time remote state backend setup
- `helm/ingress-nginx/` - ingress controller chart wrapper
- `helm/app/` - application chart
- `app/` - Node.js app source + Dockerfile
- `deploy.sh` - end-to-end deploy (infra + image + helm)
- `destroy.sh` - clean teardown

## Prerequisites

Install these locally:

- `terraform` (>= 1.5)
- `aws` CLI v2
- `docker`
- `kubectl`
- `helm` v3
- `python3`
- `bash`

AWS prerequisites:

- AWS account with permissions for VPC, EKS, IAM, ELB, Route53, ACM, ECR, S3, DynamoDB
- A public Route53 hosted zone (example: `example.com`)
- AWS credentials configured locally (`aws configure` or `AWS_PROFILE`)

## Clone And Run On AWS

### 1) Clone repository

```bash
git clone <your-repo-url>
cd Terraform-ecs-infra
chmod +x deploy.sh destroy.sh
```

### 2) Configure AWS credentials

```bash
aws configure
aws sts get-caller-identity
```

### 3) Bootstrap Terraform remote backend (S3 + DynamoDB)

If this is your first deployment in a fresh AWS account:

```bash
cd terraform/bootstrap-backend
terraform init
terraform apply
cd ../..
```

> If bucket names are already taken globally, update names in `terraform/backend.tf` and `terraform/bootstrap-backend/main.tf`.

### 4) Configure Terraform variables

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
```

Edit `terraform.tfvars` and set at least:

- `aws_region`
- `project`, `environment`
- `hosted_zone_name` (your existing public Route53 zone)
- `app_subdomain` (for app URL)
- optional: `eks_cluster_access_principal_arns` for CI users/roles

Then go back to repo root:

```bash
cd ..
```

### 5) Create ECR repository (required, not Terraform-managed)

Default expected name pattern is `<project>-<environment>-express-api`.

Example:

```bash
aws ecr create-repository --repository-name eks-track-dev-express-api --region us-east-1
```

### 6) Deploy everything

```bash
./deploy.sh
```

This script handles:

1. Terraform init/apply (staged for ingress LB + DNS)
2. kubeconfig update
3. Docker build + push to ECR
4. Helm install/upgrade for ingress and app

### 7) Verify deployment

```bash
kubectl get pods -A
kubectl get svc -n ingress-nginx
```

Check app endpoint:

```bash
terraform -chdir=terraform output app_fqdn
curl -I https://<your-app-domain>
```

## GitHub Actions (Optional CI/CD)

Workflow file: `.github/workflows/deploy.yaml`

Configure these repository secrets:

- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_SESSION_TOKEN` (only when using temporary credentials)

Optional variables:

- `AWS_REGION`
- `ECR_REPOSITORY_NAME`
- `ECR_REPOSITORY_URL`

## Destroy / Cleanup

```bash
./destroy.sh --yes
```

This removes cluster/app resources. Remote state backend (S3/DynamoDB) and ECR images may remain unless deleted separately.
