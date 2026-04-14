locals {
  name_prefix = "${var.project}-${var.environment}"

  cluster_name = var.cluster_name != "" ? var.cluster_name : "${var.project}-${var.environment}-eks"

  default_tags = {
    Project     = var.project
    Environment = var.environment
    ManagedBy   = "Terraform"
  }

  # ACM primary name: literal wildcard for subdomains under the hosted zone.
  acm_primary_domain_name = "*.${var.hosted_zone_name}"
}

module "vpc" {
  source = "./modules/vpc"

  name_prefix = local.name_prefix
  vpc_cidr    = var.vpc_cidr

  public_subnet_cidrs  = var.public_subnet_cidrs
  private_subnet_cidrs = var.private_subnet_cidrs

  cluster_name = local.cluster_name

  tags = local.default_tags
}

module "eks" {
  source = "./modules/eks"

  name_prefix = local.name_prefix

  cluster_name       = local.cluster_name
  kubernetes_version = var.kubernetes_version
  cluster_subnet_ids = concat(module.vpc.public_subnet_ids, module.vpc.private_subnet_ids)
  private_subnet_ids = module.vpc.private_subnet_ids
  node_instance_type = var.node_instance_type
  node_min_size      = var.node_min_size
  node_desired_size  = var.node_desired_size
  node_max_size      = var.node_max_size

  cluster_access_principal_arns = var.eks_cluster_access_principal_arns

  tags = local.default_tags

  depends_on = [module.vpc]
}

# Runs `aws eks update-kubeconfig` only when the cluster identity changes (create or replace).
# Re-running `terraform apply` with no cluster changes leaves triggers unchanged, so local-exec does not run again.
resource "null_resource" "kubeconfig" {
  triggers = {
    cluster_name = module.eks.cluster_name
    endpoint     = module.eks.cluster_endpoint
    ca_data      = module.eks.cluster_certificate_authority_data
  }

  provisioner "local-exec" {
    command = "aws eks update-kubeconfig --region ${var.aws_region} --name ${module.eks.cluster_name}"
  }

  depends_on = [module.eks]
}
