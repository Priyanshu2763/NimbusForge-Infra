variable "name_prefix" {
  description = "Naming prefix: <project>-<environment>."
  type        = string
}

variable "cluster_name" {
  description = "EKS cluster name."
  type        = string
}

variable "kubernetes_version" {
  description = "Kubernetes server version."
  type        = string
}

variable "cluster_subnet_ids" {
  description = "Subnet IDs for the EKS control plane (typically public + private across AZs)."
  type        = list(string)
}

variable "private_subnet_ids" {
  description = "Private subnet IDs for the managed node group only."
  type        = list(string)
}

variable "node_instance_type" {
  description = "Worker node instance type."
  type        = string
}

variable "node_min_size" {
  type = number
}

variable "node_desired_size" {
  type = number
}

variable "node_max_size" {
  type = number
}

variable "tags" {
  type    = map(string)
  default = {}
}

variable "cluster_access_principal_arns" {
  description = "IAM role/user ARNs allowed to call the Kubernetes API (EKS access entries), e.g. GitHub Actions OIDC deploy role."
  type        = list(string)
  default     = []
}
