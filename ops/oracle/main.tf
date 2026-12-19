# Oracle Resource Manager supplies these two inputs from the current account.
# The archive contains only public key material and a single allowed IPv4 address.
terraform {
  required_version = ">= 1.2"
  required_providers {
    oci = {
      source  = "oracle/oci"
      version = ">= 6.0.0, < 9.0.0"
    }
  }
}
variable "region" { type = string }
variable "compartment_ocid" { type = string }
provider "oci" { region = var.region }
variable "size" {
  type        = string
  default     = "a1-small"
  description = "Always Free single server: a1-small, a1-full or micro"
  validation {
    condition     = contains(["a1-small", "a1-full", "micro"], var.size)
    error_message = "Select an Always Free size."
  }
}

locals {
  label    = "wc2030-morocco"
  admin_ip = trimspace(file("operator-ip.txt"))
  shape    = var.size == "micro" ? "VM.Standard.E2.1.Micro" : "VM.Standard.A1.Flex"
  cores    = var.size == "a1-full" ? 2 : 1
  ssh      = trimspace(file("operator.pub"))
}

data "oci_identity_availability_domains" "ads" {
  compartment_id = var.compartment_ocid
}

data "oci_core_images" "ubuntu" {
  compartment_id   = var.compartment_ocid
  operating_system = "Canonical Ubuntu"
  shape            = local.shape
  state            = "AVAILABLE"
  sort_by          = "TIMECREATED"
  sort_order       = "DESC"
  filter {
    name   = "display_name"
    values = var.size == "micro" ? ["^Canonical-Ubuntu-24[.]04-(Minimal-)?[0-9]+-[0-9]+$"] : ["^Canonical-Ubuntu-24[.]04-.*aarch64-.*"]
    regex  = true
  }
}

resource "oci_core_vcn" "app" {
  compartment_id = var.compartment_ocid
  cidr_blocks    = ["10.73.0.0/16"]
  display_name   = local.label
  dns_label      = "wc2030"
}

resource "oci_core_internet_gateway" "web" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.app.id
  enabled        = true
  display_name   = local.label
}

resource "oci_core_route_table" "web" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.app.id
  display_name   = local.label
  route_rules {
    network_entity_id = oci_core_internet_gateway.web.id
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
  }
}

resource "oci_core_security_list" "web" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.app.id
  display_name   = local.label
  egress_security_rules {
    destination = "0.0.0.0/0"
    protocol    = "all"
  }
  dynamic "ingress_security_rules" {
    for_each = { "22" = format("%s/32", local.admin_ip), "80" = "0.0.0.0/0", "443" = "0.0.0.0/0" }
    content {
      source   = ingress_security_rules.value
      protocol = "6"
      tcp_options {
        min = tonumber(ingress_security_rules.key)
        max = tonumber(ingress_security_rules.key)
      }
    }
  }
  # Allow path MTU discovery.
  ingress_security_rules {
    source   = "0.0.0.0/0"
    protocol = "1"
    icmp_options {
      type = 3
      code = 4
    }
  }
}

resource "oci_core_subnet" "web" {
  compartment_id    = var.compartment_ocid
  cidr_block        = "10.73.1.0/24"
  vcn_id            = oci_core_vcn.app.id
  route_table_id    = oci_core_route_table.web.id
  security_list_ids = [oci_core_security_list.web.id]
  display_name      = local.label
  dns_label         = "web"
}

resource "oci_core_instance" "web" {
  compartment_id      = var.compartment_ocid
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
  display_name        = local.label
  shape               = local.shape
  dynamic "shape_config" {
    for_each = var.size == "micro" ? [] : [local.cores]
    content {
      ocpus         = shape_config.value
      memory_in_gbs = 6 * shape_config.value
    }
  }
  source_details {
    source_type             = "image"
    source_id               = data.oci_core_images.ubuntu.images[0].id
    boot_volume_size_in_gbs = 50
    boot_volume_vpus_per_gb = 10
  }
  create_vnic_details {
    subnet_id        = oci_core_subnet.web.id
    assign_public_ip = true
    hostname_label   = "app"
  }
  instance_options {
    are_legacy_imds_endpoints_disabled = true
  }
  metadata = {
    ssh_authorized_keys = local.ssh
  }
  lifecycle {
    prevent_destroy = true
    ignore_changes  = [source_details[0].source_id]
    precondition {
      condition     = can(cidrnetmask(format("%s/32", local.admin_ip))) && can(regex("^ssh-(rsa|ed25519) ", local.ssh))
      error_message = "The operator address must be a single IPv4 and the key must be a public SSH key."
    }
  }
}

output "website_ip" { value = oci_core_instance.web.public_ip }
output "image" { value = data.oci_core_images.ubuntu.images[0].display_name }
