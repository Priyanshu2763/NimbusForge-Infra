output "state_bucket" {
  description = "S3 bucket for Terraform state."
  value       = local.bucket_name
}

output "lock_table" {
  description = "DynamoDB table used for state locking."
  value       = aws_dynamodb_table.terraform_locks.name
}
