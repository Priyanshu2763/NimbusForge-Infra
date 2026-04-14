# -----------------------------------------------------------------------------
# ACM wildcard certificate for *.hosted_zone_name (DNS validation in Route53).
# Certificate is created in var.aws_region — same region required for NLB/ALB use.
# -----------------------------------------------------------------------------

locals {
  # Single source of truth with aws_acm_certificate.wildcard subject_alternative_names.
  acm_subject_domain_names = distinct(compact(concat(
    var.acm_subject_alternative_names,
    var.acm_include_hosted_zone_apex_as_san ? [var.hosted_zone_name] : []
  )))
  # Static keys for Route53 validation records (for_each keys must not depend on apply-time cert attributes).
  acm_validation_domain_names = var.create_acm_wildcard_certificate ? toset(distinct(concat(
    [local.acm_primary_domain_name],
    local.acm_subject_domain_names
  ))) : toset([])
}

resource "aws_acm_certificate" "wildcard" {
  count = var.create_acm_wildcard_certificate ? 1 : 0

  domain_name               = local.acm_primary_domain_name
  subject_alternative_names = local.acm_subject_domain_names

  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }

  tags = merge(local.default_tags, {
    Name = "${local.name_prefix}-acm-wildcard"
  })
}

resource "aws_route53_record" "acm_validation" {
  for_each = local.acm_validation_domain_names

  allow_overwrite = true
  name = one([
    for dvo in aws_acm_certificate.wildcard[0].domain_validation_options : dvo.resource_record_name
    if dvo.domain_name == each.key
  ])
  records = [one([
    for dvo in aws_acm_certificate.wildcard[0].domain_validation_options : dvo.resource_record_value
    if dvo.domain_name == each.key
  ])]
  ttl = 60
  type = one([
    for dvo in aws_acm_certificate.wildcard[0].domain_validation_options : dvo.resource_record_type
    if dvo.domain_name == each.key
  ])
  zone_id = data.aws_route53_zone.main[0].zone_id
}

resource "aws_acm_certificate_validation" "wildcard" {
  count = var.create_acm_wildcard_certificate ? 1 : 0

  certificate_arn         = aws_acm_certificate.wildcard[0].arn
  validation_record_fqdns = [for r in aws_route53_record.acm_validation : r.fqdn]
}
