import { TEAMS_HOSTS } from '../constants.js';

export function getTrustedHttpsUrl(value: string, hosts: readonly string[]): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      !url.port && hosts.includes(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

export const isTeamsCookieDomain = (domain: string | undefined): boolean =>
  domain !== undefined && TEAMS_HOSTS.includes(domain.toLowerCase().replace(/^\./, ''));
