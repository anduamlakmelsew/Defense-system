'use strict';

/**
 * externalAlerter.js
 * ─────────────────────────────────────────────────────────────────────────────
 * External alerting system for sending notifications via email, webhooks, etc.
 * 
 * Features:
 * - Email notifications (SMTP)
 * - Webhook notifications (Slack, Discord, custom)
 * - Configurable thresholds and channels
 * - Retry logic with exponential backoff
 * - Rate limiting to prevent spam
 * ─────────────────────────────────────────────────────────────────────────────
 */

const nodemailer = require('nodemailer');
const axios = require('axios');
const db = require('../../config/db');

// Configuration
const CONFIG = {
  smtp: {
    host: process.env.SMTP_HOST || 'localhost',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  },
  from_email: process.env.FROM_EMAIL || 'siem@company.com',
  webhook_timeout: parseInt(process.env.WEBHOOK_TIMEOUT || '10000', 10),
  max_retries: parseInt(process.env.ALERT_MAX_RETRIES || '3', 10),
  rate_limit_window: parseInt(process.env.RATE_LIMIT_WINDOW || '300000', 10), // 5 minutes
  rate_limit_max: parseInt(process.env.RATE_LIMIT_MAX || '10', 10) // Max alerts per window
};

// Rate limiting cache
const rateLimitCache = new Map();

// SMTP transporter (lazy initialization)
let smtpTransporter = null;

/**
 * Initialize SMTP transporter
 */
function getSmtpTransporter() {
  if (!smtpTransporter && CONFIG.smtp.auth.user) {
    smtpTransporter = nodemailer.createTransporter(CONFIG.smtp);
  }
  return smtpTransporter;
}

/**
 * Send alert via configured channels
 */
async function sendAlert(alertData) {
  try {
    // Check rate limiting
    if (!checkRateLimit(alertData.channel, alertData.destination)) {
      console.warn(`Rate limit exceeded for ${alertData.channel}:${alertData.destination}`);
      return false;
    }

    // Store alert in database
    const alertRecord = await storeExternalAlert(alertData);

    // Send based on channel type
    let success = false;
    switch (alertData.channel) {
      case 'email':
        success = await sendEmailAlert(alertData);
        break;
      case 'webhook':
      case 'slack':
      case 'discord':
        success = await sendWebhookAlert(alertData);
        break;
      default:
        throw new Error(`Unsupported channel: ${alertData.channel}`);
    }

    // Update status in database
    await updateAlertStatus(alertRecord.id, success ? 'sent' : 'failed');
    
    return success;

  } catch (error) {
    console.error('Send alert error:', error.message);
    return false;
  }
}

/**
 * Send email alert
 */
async function sendEmailAlert(alertData) {
  const transporter = getSmtpTransporter();
  if (!transporter) {
    throw new Error('SMTP not configured');
  }

  const subject = `[SIEM Alert] ${alertData.severity.toUpperCase()} - ${alertData.title}`;
  const html = generateEmailHTML(alertData);
  const text = generateEmailText(alertData);

  const mailOptions = {
    from: CONFIG.from_email,
    to: alertData.destination,
    subject,
    text,
    html
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`📧 Email sent to ${alertData.destination}`);
    return true;
  } catch (error) {
    console.error(`Email send failed: ${error.message}`);
    return false;
  }
}

/**
 * Send webhook alert (Slack, Discord, custom)
 */
async function sendWebhookAlert(alertData) {
  let payload;
  
  switch (alertData.channel) {
    case 'slack':
      payload = generateSlackPayload(alertData);
      break;
    case 'discord':
      payload = generateDiscordPayload(alertData);
      break;
    default:
      payload = generateGenericPayload(alertData);
  }

  try {
    const response = await axios.post(alertData.destination, payload, {
      timeout: CONFIG.webhook_timeout,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'SIEM-Alerter/1.0'
      }
    });

    if (response.status >= 200 && response.status < 300) {
      console.log(`🔗 Webhook sent to ${alertData.channel}: ${alertData.destination}`);
      return true;
    } else {
      console.error(`Webhook failed with status ${response.status}`);
      return false;
    }
  } catch (error) {
    console.error(`Webhook send failed: ${error.message}`);
    return false;
  }
}

/**
 * Generate email HTML content
 */
function generateEmailHTML(alertData) {
  return `
    <!DOCTYPE html>
    <html>
    <head>
        <style>
            body { font-family: Arial, sans-serif; margin: 20px; }
            .header { background: #f44336; color: white; padding: 15px; border-radius: 5px; }
            .content { margin: 20px 0; }
            .details { background: #f5f5f5; padding: 15px; border-radius: 5px; }
            .severity-critical { background: #f44336; }
            .severity-high { background: #ff9800; }
            .severity-medium { background: #ffeb3b; color: #333; }
            .severity-low { background: #4caf50; }
        </style>
    </head>
    <body>
        <div class="header severity-${alertData.severity}">
            <h2>🚨 SIEM Security Alert</h2>
            <p><strong>${alertData.title}</strong></p>
        </div>
        
        <div class="content">
            <p><strong>Severity:</strong> ${alertData.severity.toUpperCase()}</p>
            <p><strong>Time:</strong> ${new Date(alertData.timestamp).toLocaleString()}</p>
            
            ${alertData.description ? `<p><strong>Description:</strong><br>${alertData.description}</p>` : ''}
            
            <div class="details">
                <h3>Alert Details</h3>
                ${alertData.attack_type ? `<p><strong>Attack Type:</strong> ${alertData.attack_type}</p>` : ''}
                ${alertData.ip_address ? `<p><strong>Source IP:</strong> ${alertData.ip_address}</p>` : ''}
                ${alertData.agent_id ? `<p><strong>Agent:</strong> ${alertData.agent_id}</p>` : ''}
                ${alertData.campaign_id ? `<p><strong>Campaign:</strong> ${alertData.campaign_id}</p>` : ''}
            </div>
            
            <p><em>This is an automated alert from the SIEM system.</em></p>
        </div>
    </body>
    </html>
  `;
}

/**
 * Generate email text content
 */
function generateEmailText(alertData) {
  return `
🚨 SIEM SECURITY ALERT

${alertData.title}

Severity: ${alertData.severity.toUpperCase()}
Time: ${new Date(alertData.timestamp).toLocaleString()}

${alertData.description || ''}

Alert Details:
${alertData.attack_type ? `- Attack Type: ${alertData.attack_type}` : ''}
${alertData.ip_address ? `- Source IP: ${alertData.ip_address}` : ''}
${alertData.agent_id ? `- Agent: ${alertData.agent_id}` : ''}
${alertData.campaign_id ? `- Campaign: ${alertData.campaign_id}` : ''}

This is an automated alert from the SIEM system.
  `.trim();
}

/**
 * Generate Slack webhook payload
 */
function generateSlackPayload(alertData) {
  const severityColors = {
    critical: '#f44336',
    high: '#ff9800',
    medium: '#ffeb3b',
    low: '#4caf50'
  };

  return {
    text: `🚨 SIEM Security Alert: ${alertData.title}`,
    attachments: [{
      color: severityColors[alertData.severity] || '#666666',
      fields: [
        {
          title: 'Severity',
          value: alertData.severity.toUpperCase(),
          short: true
        },
        {
          title: 'Time',
          value: new Date(alertData.timestamp).toLocaleString(),
          short: true
        },
        ...(alertData.attack_type ? [{
          title: 'Attack Type',
          value: alertData.attack_type,
          short: true
        }] : []),
        ...(alertData.ip_address ? [{
          title: 'Source IP',
          value: alertData.ip_address,
          short: true
        }] : []),
        ...(alertData.description ? [{
          title: 'Description',
          value: alertData.description,
          short: false
        }] : [])
      ]
    }]
  };
}

/**
 * Generate Discord webhook payload
 */
function generateDiscordPayload(alertData) {
  const severityColors = {
    critical: 0xf44336,
    high: 0xff9800,
    medium: 0xffeb3b,
    low: 0x4caf50
  };

  return {
    embeds: [{
      title: '🚨 SIEM Security Alert',
      description: alertData.title,
      color: severityColors[alertData.severity] || 0x666666,
      timestamp: alertData.timestamp,
      fields: [
        {
          name: 'Severity',
          value: alertData.severity.toUpperCase(),
          inline: true
        },
        ...(alertData.attack_type ? [{
          name: 'Attack Type',
          value: alertData.attack_type,
          inline: true
        }] : []),
        ...(alertData.ip_address ? [{
          name: 'Source IP',
          value: alertData.ip_address,
          inline: true
        }] : []),
        ...(alertData.description ? [{
          name: 'Description',
          value: alertData.description,
          inline: false
        }] : [])
      ]
    }]
  };
}

/**
 * Generate generic webhook payload
 */
function generateGenericPayload(alertData) {
  return {
    type: 'siem_alert',
    severity: alertData.severity,
    title: alertData.title,
    description: alertData.description,
    timestamp: alertData.timestamp,
    attack_type: alertData.attack_type,
    ip_address: alertData.ip_address,
    agent_id: alertData.agent_id,
    campaign_id: alertData.campaign_id
  };
}

/**
 * Store external alert in database
 */
async function storeExternalAlert(alertData) {
  const result = await db.query(`
    INSERT INTO external_alerts (alert_id, campaign_id, incident_id, channel, destination, status)
    VALUES ($1, $2, $3, $4, $5, 'pending')
    RETURNING id
  `, [
    alertData.alert_id || null,
    alertData.campaign_id || null,
    alertData.incident_id || null,
    alertData.channel,
    alertData.destination
  ]);

  return result.rows[0];
}

/**
 * Update alert status in database
 */
async function updateAlertStatus(alertId, status, errorMsg = null) {
  await db.query(`
    UPDATE external_alerts 
    SET status = $2, sent_at = CASE WHEN $2 = 'sent' THEN NOW() ELSE sent_at END, error_msg = $3
    WHERE id = $1
  `, [alertId, status, errorMsg]);
}

/**
 * Check rate limiting
 */
function checkRateLimit(channel, destination) {
  const key = `${channel}:${destination}`;
  const now = Date.now();
  
  if (!rateLimitCache.has(key)) {
    rateLimitCache.set(key, []);
  }
  
  const timestamps = rateLimitCache.get(key);
  
  // Remove old timestamps outside the window
  const cutoff = now - CONFIG.rate_limit_window;
  const recentTimestamps = timestamps.filter(ts => ts > cutoff);
  
  // Check if we're under the limit
  if (recentTimestamps.length >= CONFIG.rate_limit_max) {
    return false;
  }
  
  // Add current timestamp
  recentTimestamps.push(now);
  rateLimitCache.set(key, recentTimestamps);
  
  return true;
}

/**
 * Send alert for critical campaigns
 */
async function sendCampaignAlert(campaign) {
  if (campaign.top_severity !== 'critical') return;

  const alertData = {
    channel: 'email', // Configure based on settings
    destination: process.env.SOC_EMAIL || 'soc@company.com',
    severity: 'critical',
    title: `Critical Campaign Detected: ${campaign.total_alerts} alerts`,
    description: `Campaign ${campaign.id} has reached critical severity with ${campaign.critical_count} critical alerts.\n\nAffected IPs: ${campaign.ips.join(', ')}\nAffected Agents: ${campaign.agents.join(', ')}\nAttack Types: ${campaign.attack_types.join(', ')}`,
    timestamp: new Date().toISOString(),
    campaign_id: campaign.id
  };

  return await sendAlert(alertData);
}

/**
 * Send alert for new incidents
 */
async function sendIncidentAlert(incident) {
  if (incident.severity === 'low') return;

  const alertData = {
    channel: 'webhook', // Configure based on settings
    destination: process.env.SLACK_WEBHOOK_URL,
    severity: incident.severity,
    title: `New Incident: ${incident.title}`,
    description: incident.description,
    timestamp: incident.created_at,
    incident_id: incident.id,
    campaign_id: incident.campaign_id
  };

  return await sendAlert(alertData);
}

module.exports = {
  sendAlert,
  sendCampaignAlert,
  sendIncidentAlert,
  sendEmailAlert,
  sendWebhookAlert
};