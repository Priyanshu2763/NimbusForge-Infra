# -----------------------------------------------------------------------------
# Route53 alias for the app subdomain → ingress-nginx (or equivalent) NLB/ALB.
# The zone must already exist; only records are managed here.
# -----------------------------------------------------------------------------

locals {
  app_fqdn = "${var.app_subdomain}.${var.hosted_zone_name}"
  # Single zone lookup for app alias records and/or ACM DNS validation.
  manage_route53_zone_lookup = var.create_route53_app_record || var.create_acm_wildcard_certificate
}

data "aws_route53_zone" "main" {
  count = local.manage_route53_zone_lookup ? 1 : 0

  name         = var.hosted_zone_name
  private_zone = false
}

# Discovers the cloud-provisioned LoadBalancer for the ingress controller Service.
# Requires the controller to be installed and an LB to exist before this apply succeeds.
data "aws_lb" "ingress" {
  count = var.create_route53_app_record ? 1 : 0

  tags = merge(
    {
      "kubernetes.io/service-name"                       = "${var.ingress_controller_service_namespace}/${var.ingress_controller_service_name}"
      "kubernetes.io/cluster/${module.eks.cluster_name}" = var.eks_ingress_lb_cluster_tag_value
    },
    var.ingress_load_balancer_lookup_tag_overrides
  )

  depends_on = [module.eks]
}

resource "aws_route53_record" "app" {
  count = var.create_route53_app_record ? 1 : 0

  zone_id = data.aws_route53_zone.main[0].zone_id
  name    = local.app_fqdn
  type    = "A"

  alias {
    name                   = data.aws_lb.ingress[0].dns_name
    zone_id                = data.aws_lb.ingress[0].zone_id
    evaluate_target_health = true
  }
}
