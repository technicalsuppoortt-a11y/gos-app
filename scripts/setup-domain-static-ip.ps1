# Provision a static outbound IPv4 address for Namecheap API whitelisting
# using Google Cloud Router + Cloud NAT (idempotent — safe to re-run).
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts/setup-domain-static-ip.ps1
# Optional overrides:
#   powershell -ExecutionPolicy Bypass -File scripts/setup-domain-static-ip.ps1 -ProjectId gos-app-3c7fb -Region us-central1 -Network default

param(
  [string]$ProjectId = "gos-app-3c7fb",
  [string]$Region = "us-central1",
  [string]$Network = "default",
  [string]$AddressName = "gos-namecheap-egress-ip",
  [string]$RouterName = "gos-domain-router",
  [string]$NatName = "gos-domain-nat"
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  Write-Error "gcloud CLI is not installed or not in PATH. Install it from https://cloud.google.com/sdk/docs/install and run 'gcloud auth login'."
  exit 1
}

Write-Host "==> Setting active GCP project to $ProjectId" -ForegroundColor Cyan
gcloud config set project $ProjectId | Out-Null

Write-Host "==> Ensuring Compute Engine API is enabled" -ForegroundColor Cyan
gcloud services enable compute.googleapis.com --project=$ProjectId | Out-Null

Write-Host "==> Checking static external IPv4 '$AddressName' in $Region..." -ForegroundColor Cyan
$existingIp = gcloud compute addresses describe $AddressName --region=$Region --project=$ProjectId --format="value(address)" 2>$null
if (-not $existingIp) {
  Write-Host "    Creating static IPv4 '$AddressName'..." -ForegroundColor Yellow
  gcloud compute addresses create $AddressName --region=$Region --project=$ProjectId | Out-Null
  $existingIp = gcloud compute addresses describe $AddressName --region=$Region --project=$ProjectId --format="value(address)"
}
Write-Host "    Static IPv4 ready: $existingIp" -ForegroundColor Green

Write-Host "==> Checking Cloud Router '$RouterName' on VPC '$Network'..." -ForegroundColor Cyan
$routerExists = gcloud compute routers describe $RouterName --region=$Region --project=$ProjectId --format="value(name)" 2>$null
if (-not $routerExists) {
  Write-Host "    Creating Cloud Router '$RouterName'..." -ForegroundColor Yellow
  gcloud compute routers create $RouterName --network=$Network --region=$Region --project=$ProjectId | Out-Null
}
Write-Host "    Cloud Router ready." -ForegroundColor Green

Write-Host "==> Checking Cloud NAT '$NatName'..." -ForegroundColor Cyan
$natExists = gcloud compute routers nats describe $NatName --router=$RouterName --region=$Region --project=$ProjectId --format="value(name)" 2>$null
if (-not $natExists) {
  Write-Host "    Creating Cloud NAT '$NatName' bound to $AddressName..." -ForegroundColor Yellow
  gcloud compute routers nats create $NatName `
    --router=$RouterName `
    --region=$Region `
    --project=$ProjectId `
    --nat-all-subnet-ip-ranges `
    --nat-external-ip-pool=$AddressName | Out-Null
} else {
  Write-Host "    Cloud NAT '$NatName' already exists. Verifying IP pool..." -ForegroundColor Gray
}

Write-Host ""
Write-Host "=================================================================" -ForegroundColor Green
Write-Host " STATIC OUTBOUND IP READY FOR NAMECHEAP WHITELISTING" -ForegroundColor Green
Write-Host "=================================================================" -ForegroundColor Green
Write-Host " Static IPv4 Address : $existingIp" -ForegroundColor White
Write-Host " Project             : $ProjectId" -ForegroundColor White
Write-Host " Region              : $Region" -ForegroundColor White
Write-Host " VPC Network         : $Network" -ForegroundColor White
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "1. Add '$existingIp' to Namecheap Dashboard -> Profile -> Tools -> API Access -> Whitelisted IPs."
Write-Host "2. Add this line to functions/.env.$ProjectId :"
Write-Host "     DOMAIN_VPC_NETWORK=$Network" -ForegroundColor Yellow
Write-Host "3. Deploy the 4 domain/payment Cloud Functions:"
Write-Host "     firebase deploy --only functions:domainProvider,functions:domainProviderApi,functions:stripeWebhook,functions:paymobWebhook -P production" -ForegroundColor Yellow
Write-Host "4. In /super-admin/domains -> Registrar API Credentials:"
Write-Host "   - Enter your production ApiUser, ApiKey, UserName, and ClientIp = $existingIp"
Write-Host "   - Switch Environment to 'Production (Live Domains)'"
Write-Host "   - Click 'Test Connection' and confirm the detected Outbound IP matches $existingIp"
Write-Host "   - Click 'Save Registrar Config' and then 'Sync Namecheap Live Costs'"
Write-Host ""
