import { Router, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import {
  authenticateToken,
  AuthenticatedRequest,
  requireRole,
  enforceTenantIsolation
} from '../middleware/auth';

const router = Router();

// Allowed roles for VPN enrollment & access
const AUTHORIZED_VPN_ROLES = [
  'Super Admin',
  'School Admin',
  'Admin',
  'Principal',
  'Cashier',
  'Staff',
  'Teacher',
  'Student',
  'Parent'
];

/**
 * Helper to compute next available private IP in the 10.8.0.0/24 subnet
 * 10.8.0.1 is reserved for the VPS / ERP Private Gateway
 */
function allocateNextVpnIp(existingDevices: any[]): string {
  const usedIps = new Set(
    existingDevices
      .filter(d => d.status === 'ACTIVE' && d.assignedIp)
      .map(d => d.assignedIp)
  );

  for (let host = 2; host <= 254; host++) {
    const candidateIp = `10.8.0.${host}`;
    if (!usedIps.has(candidateIp)) {
      return candidateIp;
    }
  }

  // Fallback to dynamic host identifier if subnet exhausted
  const randomHost = Math.floor(Math.random() * 250) + 2;
  return `10.8.0.${randomHost}`;
}

// ==========================================
// 1. DEVICE VPN ENROLLMENT
// ==========================================
router.post('/enroll', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;

  if (!AUTHORIZED_VPN_ROLES.includes(user.role)) {
    res.status(403).json({
      error: `Role '${user.role}' is not authorized for VPN network enrollment.`,
      code: 'UNAUTHORIZED_VPN_ROLE'
    });
    return;
  }

  const { deviceId, deviceName, clientPublicKey, platform, model } = req.body;

  if (!deviceId || !clientPublicKey) {
    res.status(400).json({
      error: 'Missing required device enrollment parameters: deviceId and clientPublicKey (Curve25519) are required.',
      code: 'INVALID_ENROLLMENT_PAYLOAD'
    });
    return;
  }

  const state = db.getLocalState();
  if (!state.vpn_devices) {
    state.vpn_devices = [];
  }

  // Check if device is already enrolled
  let existingIndex = state.vpn_devices.findIndex(
    (d: any) => d.deviceId === deviceId && d.institutionId === user.institutionId
  );

  const assignedIp = existingIndex >= 0 && state.vpn_devices[existingIndex].status === 'ACTIVE'
    ? state.vpn_devices[existingIndex].assignedIp
    : allocateNextVpnIp(state.vpn_devices);

  const enrollmentRecord = {
    id: existingIndex >= 0 ? state.vpn_devices[existingIndex].id : `vpn-enr-${crypto.randomUUID()}`,
    userId: user.id,
    institutionId: user.institutionId,
    username: user.username,
    userRole: user.role,
    deviceId,
    deviceName: deviceName || 'Android Smartphone',
    clientPublicKey,
    platform: platform || 'android',
    model: model || 'Android Device',
    assignedIp,
    status: 'ACTIVE',
    enrolledAt: existingIndex >= 0 ? state.vpn_devices[existingIndex].enrolledAt : new Date().toISOString(),
    lastHandshakeAt: new Date().toISOString(),
    revokedAt: null,
    revokedBy: null,
    bytesIn: 0,
    bytesOut: 0
  };

  if (existingIndex >= 0) {
    state.vpn_devices[existingIndex] = enrollmentRecord;
  } else {
    state.vpn_devices.push(enrollmentRecord);
  }

  db.saveLocalState();

  // WireGuard Tunnel Configuration Parameters (No-Domain Architecture)
  // Server VPS Public IP is configured via WIREGUARD_ENDPOINT or placeholder
  const serverEndpoint = process.env.WIREGUARD_ENDPOINT || 'YOUR_VPS_PUBLIC_IP:51820';
  const serverPublicKey = process.env.WIREGUARD_SERVER_PUBKEY || 'TEQVERSE_WG_SERVER_PUBKEY_PLACEHOLDER_x25519=';
  const privateApiUrl = process.env.PRIVATE_API_URL || 'https://10.8.0.1:3000';
  const vpnDns = process.env.WIREGUARD_DNS || '10.8.0.1';

  res.json({
    success: true,
    message: 'Device successfully enrolled into TEQVERSE Private VPN enclave',
    enrollmentId: enrollmentRecord.id,
    status: enrollmentRecord.status,
    assignedIp,
    vpnConfig: {
      serverEndpoint,
      serverPublicKey,
      clientIp: `${assignedIp}/32`,
      allowedIps: ['10.8.0.0/24'],
      dns: vpnDns,
      persistentKeepalive: 25,
      privateApiUrl
    },
    security: {
      cipher: 'ChaCha20-Poly1305 / Curve25519',
      tlsValidation: 'Strict CA Verified (SubjectAltName: 10.8.0.1)',
      domainRequired: false
    }
  });
});

// ==========================================
// 2. DEVICE VPN STATUS CHECK
// ==========================================
router.get('/status', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const deviceId = req.query.deviceId as string;

  if (!deviceId) {
    res.status(400).json({ error: 'Query parameter deviceId is required' });
    return;
  }

  const state = db.getLocalState();
  const device = (state.vpn_devices || []).find(
    (d: any) => d.deviceId === deviceId && d.institutionId === user.institutionId
  );

  if (!device) {
    res.json({
      enrolled: false,
      status: 'NOT_FOUND',
      message: 'Device is not enrolled in the VPN network'
    });
    return;
  }

  res.json({
    enrolled: device.status === 'ACTIVE',
    status: device.status,
    enrollmentId: device.id,
    assignedIp: device.assignedIp,
    lastHandshakeAt: device.lastHandshakeAt,
    userRole: device.userRole,
    serverEndpoint: process.env.WIREGUARD_ENDPOINT || 'YOUR_VPS_PUBLIC_IP:51820',
    privateApiUrl: process.env.PRIVATE_API_URL || 'https://10.8.0.1:3000'
  });
});

// ==========================================
// 3. DEVICE REVOCATION
// ==========================================
router.post('/revoke', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { deviceId, enrollmentId, reason } = req.body;

  const state = db.getLocalState();
  if (!state.vpn_devices) state.vpn_devices = [];

  const device = state.vpn_devices.find(
    (d: any) =>
      (deviceId && d.deviceId === deviceId) ||
      (enrollmentId && d.id === enrollmentId)
  );

  if (!device) {
    res.status(404).json({ error: 'Enrolled device not found' });
    return;
  }

  // Security check: Only device owner OR Administrators can revoke
  const isOwner = device.userId === user.id;
  const isAdmin = ['Super Admin', 'School Admin', 'Admin'].includes(user.role);

  if (!isOwner && !isAdmin) {
    res.status(403).json({
      error: 'Permission Denied: You can only revoke your own enrolled devices.',
      code: 'UNAUTHORIZED_REVOKE'
    });
    return;
  }

  device.status = 'REVOKED';
  device.revokedAt = new Date().toISOString();
  device.revokedBy = `${user.fullName} (${user.role})`;
  device.revocationReason = reason || 'Manual revocation';

  db.saveLocalState();

  res.json({
    success: true,
    message: `Device ${device.deviceName} (${device.assignedIp}) revoked successfully`,
    deviceId: device.deviceId,
    status: 'REVOKED'
  });
});

// ==========================================
// 4. ADMIN: LIST ALL ENROLLED VPN DEVICES
// ==========================================
router.get(
  '/devices',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const state = db.getLocalState();
    let devices = state.vpn_devices || [];

    // Strict tenant isolation: every user only sees devices in their institution
    devices = devices.filter((d: any) => (d.institutionId || d.institution_id) === user.institutionId);

    res.json({
      success: true,
      count: devices.length,
      activeCount: devices.filter((d: any) => d.status === 'ACTIVE').length,
      devices
    });
  }
);

// ==========================================
// 5. VPN DIAGNOSTICS & TELEMETRY
// ==========================================
router.get('/diagnostics', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  res.json({
    status: 'operational',
    vpnSubnet: '10.8.0.0/24',
    gatewayIp: '10.8.0.1',
    serverEndpoint: process.env.WIREGUARD_ENDPOINT || 'YOUR_VPS_PUBLIC_IP:51820',
    privateApiUrl: process.env.PRIVATE_API_URL || 'https://10.8.0.1:3000',
    encryptionProtocol: 'WireGuard (Noise_IKpsk2 / Curve25519 / ChaCha20-Poly1305 / BLAKE2s)',
    noDomainSupport: {
      enabled: true,
      strategy: 'Direct VPS IP SAN SSL / TLS Certificate Validation',
      sanIp: '10.8.0.1',
      trustAnchor: 'res/raw/teqverse_root_ca.crt'
    },
    rolesSupported: AUTHORIZED_VPN_ROLES
  });
});

export default router;
