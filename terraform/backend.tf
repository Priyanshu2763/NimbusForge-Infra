# Remote state: S3 + DynamoDB locking. Bucket and table must exist (see ../terraform/bootstrap-backend).
terraform {
  backend "s3" {
    bucket         = "ai-hackathon-terraform"
    key            = "eks/main/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    dynamodb_table = "ai-hackathon-terraform-locks"
  }
}
