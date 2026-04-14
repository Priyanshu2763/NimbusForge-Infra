output "aws_region" {
  description = "AWS region used for this stack (for deploy scripts and kubectl)."
  value       = var.aws_region
}

output "vpc_id" {
  description = "ID of the VPC."
  value       = module.vpc.vpc_id
}

output "public_subnet_ids" {
  description = "IDs of public subnets."
  value       = module.vpc.public_subnet_ids
}

output "private_subnet_ids" {
  description = "IDs of private subnets."
  value       = module.vpc.private_subnet_ids
}

output "eks_cluster_name" {
  description = "Name of the EKS cluster."
  value       = module.eks.cluster_name
}

output "eks_cluster_endpoint" {
  description = "Endpoint URL for the Kubernetes API server."
  value       = module.eks.cluster_endpoint
}

output "eks_node_group_name" {
  description = "Name of the managed node group."
  value       = module.eks.node_group_name
}

output "app_fqdn" {
  description = "Fully qualified hostname for the app (<app_subdomain>.<hosted_zone_name>)."
  value       = local.app_fqdn
}

output "route53_app_record_fqdn" {
  description = "FQDN of the Route53 alias record when create_route53_app_record is true."
  value       = var.create_route53_app_record ? aws_route53_record.app[0].fqdn : null
}

output "ingress_load_balancer_dns_name" {
  description = "DNS name of the LoadBalancer backing the ingress controller (when DNS record is enabled)."
  value       = var.create_route53_app_record ? data.aws_lb.ingress[0].dns_name : null
}

output "ingress_load_balancer_zone_id" {
  description = "Canonical hosted zone ID of the ingress LoadBalancer (alias target; when DNS record is enabled)."
  value       = var.create_route53_app_record ? data.aws_lb.ingress[0].zone_id : null
}

output "acm_wildcard_certificate_arn" {
  description = "ARN of the validated ACM certificate (*.hosted_zone_name); use on the ingress-nginx Service (NLB TLS) or ALB annotations."
  value       = var.create_acm_wildcard_certificate ? aws_acm_certificate_validation.wildcard[0].certificate_arn : null
}

output "acm_wildcard_certificate_domain_name" {
  description = "Primary domain name on the ACM certificate (wildcard)."
  value       = var.create_acm_wildcard_certificate ? aws_acm_certificate.wildcard[0].domain_name : null
}
