variable "aws_region" {
  description = "AWS region for all resources."
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Project name used in resource naming and tags (e.g. eks-track)."
  type        = string
  default     = "eks-track"
}

variable "environment" {
  description = "Environment name (e.g. dev, staging, prod)."
  type        = string
  default     = "dev"
}

variable "cluster_name" {
  description = "EKS cluster name. If empty, derived as <project>-<environment>-eks."
  type        = string
  default     = ""
}

variable "kubernetes_version" {
  description = "Kubernetes version for the EKS control plane."
  type        = string
  default     = "1.34"
}

variable "node_instance_type" {
  description = "EC2 instance type for the managed node group."
  type        = string
  default     = "t3.medium"
}

variable "node_min_size" {
  description = "Minimum number of worker nodes."
  type        = number
  default     = 1
}

variable "node_desired_size" {
  description = "Desired number of worker nodes."
  type        = number
  default     = 2
}

variable "node_max_size" {
  description = "Maximum number of worker nodes."
  type        = number
  default     = 3

  validation {
    condition     = var.node_min_size <= var.node_desired_size && var.node_desired_size <= var.node_max_size
    error_message = "Node scaling must satisfy: node_min_size <= node_desired_size <= node_max_size."
  }
}

variable "eks_cluster_access_principal_arns" {
  description = "IAM principal ARNs granted Kubernetes API access (EKS access entries). Add your GitHub Actions OIDC role here for CI deploy."
  type        = list(string)
  default     = []
}

variable "vpc_cidr" {
  description = "CIDR block for the VPC."
  type        = string
  default     = "10.0.0.0/16"
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public subnets (one per AZ, 3 total)."
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24", "10.0.3.0/24"]

  validation {
    condition     = length(var.public_subnet_cidrs) == 3
    error_message = "Provide exactly three public subnet CIDRs (one per AZ)."
  }
}

variable "private_subnet_cidrs" {
  description = "CIDR blocks for private subnets (one per AZ, 3 total)."
  type        = list(string)
  default     = ["10.0.11.0/24", "10.0.12.0/24", "10.0.13.0/24"]

  validation {
    condition     = length(var.private_subnet_cidrs) == 3
    error_message = "Provide exactly three private subnet CIDRs (one per AZ)."
  }
}

# -----------------------------------------------------------------------------
# DNS (existing public Route53 zone)
# -----------------------------------------------------------------------------

variable "hosted_zone_name" {
  description = "Existing Route53 public zone name (no trailing dot), e.g. aihackathon.clashhub.online."
  type        = string
  default     = "aihackathon.clashhub.online"
}

variable "app_subdomain" {
  description = "First label for the app record (FQDN will be <app_subdomain>.<hosted_zone_name>)."
  type        = string
  default     = "app"
}

variable "create_route53_app_record" {
  description = "Create an alias A record for the app FQDN to the ingress controller LoadBalancer. Set false until the controller Service has provisioned an AWS LB, then enable and re-apply."
  type        = bool
  default     = true
}

variable "ingress_controller_service_namespace" {
  description = "Kubernetes namespace of the Service that owns the internet-facing ingress LoadBalancer."
  type        = string
  default     = "ingress-nginx"
}

variable "ingress_controller_service_name" {
  description = "Kubernetes Service name for the ingress controller (used to match AWS LB tags)."
  type        = string
  default     = "ingress-nginx-controller"
}

variable "eks_ingress_lb_cluster_tag_value" {
  description = "Value for tag kubernetes.io/cluster/<cluster> on the LoadBalancer (typically owned or shared)."
  type        = string
  default     = "owned"
}

variable "ingress_load_balancer_lookup_tag_overrides" {
  description = "Extra AWS tags AND-matched when looking up the ingress LoadBalancer (merge with defaults)."
  type        = map(string)
  default     = {}
}

# -----------------------------------------------------------------------------
# ACM (TLS) — wildcard for subdomains under hosted_zone_name
# -----------------------------------------------------------------------------

variable "create_acm_wildcard_certificate" {
  description = "Request and validate an ACM certificate for *.<hosted_zone_name> via Route53 DNS validation."
  type        = bool
  default     = true
}

variable "acm_include_hosted_zone_apex_as_san" {
  description = "Add the zone apex (<hosted_zone_name>) as a Subject Alternative Name. Wildcard *.<zone> does not cover the apex."
  type        = bool
  default     = true
}

variable "acm_subject_alternative_names" {
  description = "Additional FQDNs on the same certificate (e.g. other subdomains). Avoid duplicating the primary wildcard or apex if already included."
  type        = list(string)
  default     = []
}
