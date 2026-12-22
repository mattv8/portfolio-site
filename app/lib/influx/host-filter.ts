export const EXCLUDED_PROXMOX_HOSTS = ['Janeway', 'Sisko', 'Picard', 'ceph', 'cephfs', 'shared-nfs'] as const;

export function isValidHostName(host: string): boolean {
  return /^[A-Za-z0-9._-]{1,64}$/.test(host) &&
    !EXCLUDED_PROXMOX_HOSTS.some((excluded) => excluded === host);
}

export function getInfluxBucket(): string {
  return process.env.INFLUX_BUCKET || 'proxmox';
}

export const EXCLUDED_HOSTS_FLUX_EXPR = EXCLUDED_PROXMOX_HOSTS
  .map((host) => `r.host != ${JSON.stringify(host)}`).join(' and ');
