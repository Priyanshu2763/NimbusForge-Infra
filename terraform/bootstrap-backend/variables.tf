variable "aws_region" {
  description = "Region for the state bucket and lock table (must match backend.tf region)."
  type        = string
  default     = "us-east-1"
}

variable "create_state_bucket" {
  description = "If false, the S3 bucket must already exist; only versioning/encryption/public-access and DynamoDB are managed."
  type        = bool
  default     = true
}
