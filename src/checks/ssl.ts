import tls from 'node:tls';
import { fetchText } from '../fetcher.js';
import type { CheckContext, CheckResult } from '../types.js';

interface CertInfo {
  valid: boolean;
  daysRemaining?: number;
  issuer?: string;
  error?: string;
}

function inspectCert(hostname: string): Promise<CertInfo> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      { host: hostname, port: 443, servername: hostname, timeout: 10000 },
      () => {
        const cert = socket.getPeerCertificate();
        const authorized = socket.authorized;
        if (!cert || Object.keys(cert).length === 0) {
          socket.end();
          return resolve({ valid: false, error: 'No certificate presented' });
        }
        const expiry = new Date(cert.valid_to).getTime();
        const daysRemaining = Math.floor((expiry - Date.now()) / 86400000);
        socket.end();
        resolve({
          valid: authorized,
          daysRemaining,
          issuer: Array.isArray(cert.issuer?.O) ? cert.issuer?.O[0] : cert.issuer?.O,
          error: authorized ? undefined : socket.authorizationError?.toString(),
        });
      }
    );
    socket.on('error', (err) => resolve({ valid: false, error: err.message }));
    socket.on('timeout', () => {
      socket.destroy();
      resolve({ valid: false, error: 'TLS handshake timed out' });
    });
  });
}

export async function checkSsl(ctx: CheckContext): Promise<CheckResult> {
  const base = { id: 'ssl', title: 'SSL Certificate', scope: 'site' as const };

  if (!ctx.origin.startsWith('https://')) {
    return {
      ...base,
      severity: 'fail',
      summary: 'Site is not served over HTTPS.',
      evidence: `origin: ${ctx.origin}`,
    };
  }

  const cert = await inspectCert(ctx.hostname);
  if (!cert.valid) {
    return {
      ...base,
      severity: 'fail',
      summary: `SSL certificate is invalid: ${cert.error ?? 'unknown error'}.`,
      evidence: `host: ${ctx.hostname}`,
    };
  }
  if (cert.daysRemaining !== undefined && cert.daysRemaining < 0) {
    return {
      ...base,
      severity: 'fail',
      summary: 'SSL certificate has expired.',
      evidence: `issuer: ${cert.issuer}`,
    };
  }
  if (cert.daysRemaining !== undefined && cert.daysRemaining < 14) {
    return {
      ...base,
      severity: 'warn',
      summary: `SSL certificate expires in ${cert.daysRemaining} day(s).`,
      evidence: `issuer: ${cert.issuer}`,
    };
  }

  // Bonus: confirm http:// redirects to https://
  let redirectNote = '';
  const httpRes = await fetchText(`http://${ctx.hostname}`);
  if (httpRes.ok && !httpRes.finalUrl.startsWith('https://')) {
    redirectNote = ' Warning: HTTP does not redirect to HTTPS.';
  }

  return {
    ...base,
    severity: redirectNote ? 'warn' : 'pass',
    summary: `Valid HTTPS certificate (${cert.daysRemaining} days left, issuer ${cert.issuer}).${redirectNote}`,
    evidence: `host: ${ctx.hostname}`,
  };
}
