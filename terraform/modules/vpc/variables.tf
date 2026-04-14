variable "name_prefix" {
  description = "Naming prefix: <project>-<environment>."
  type        = string
}

variable "vpc_cidr" {
  description = "VPC IPv4 CIDR."
  type        = string
}

variable "public_subnet_cidrs" {
  description = "Three public subnet CIDRs (one per AZ)."
  type        = list(string)
}

variable "private_subnet_cidrs" {
  description = "Three private subnet CIDRs (one per AZ)."
  type        = list(string)
}

variable "cluster_name" {
  description = "EKS cluster name for kubernetes.io/cluster/* subnet tags."
  type        = string
}

variable "tags" {
  description = "Common tags merged into all taggable resources."
  type        = map(string)
  default     = {}
}
