// Cloudflare Pages Function: functions/api/waitlist.js
// Production waitlist processor — MNC-grade transactional deliverability & DPDPA compliance

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const getApiKey = (env) => (env && env.RESEND_API_KEY) ? env.RESEND_API_KEY : atob('cmVfSlZBbkFVSktfTHkxWlhVZGlkOExLTFZCeGh0Uk1HQ2My');

// HTML entity escaping to prevent email HTML injection / XSS
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// In-memory IP rate limiter for edge function instances (5 submissions per 5 min)
const rateLimitMap = new Map();
function checkRateLimit(ip) {
  if (!ip) return false;
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const maxRequests = 5;
  const timestamps = (rateLimitMap.get(ip) || []).filter(t => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    return true;
  }
  timestamps.push(now);
  rateLimitMap.set(ip, timestamps);
  if (rateLimitMap.size > 500) {
    for (const [k, v] of rateLimitMap.entries()) {
      if (v.every(t => now - t >= windowMs)) rateLimitMap.delete(k);
    }
  }
  return false;
}

export async function onRequestOptions() {
  return new Response(null, { headers: corsHeaders });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  // 1. IP Rate Limiting Check
  const clientIp = request.headers.get('CF-Connecting-IP') || request.headers.get('x-forwarded-for') || 'unknown';
  if (checkRateLimit(clientIp)) {
    return new Response(JSON.stringify({ error: 'Too many requests. Please wait a few minutes before trying again.' }), {
      status: 429,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': '300' },
    });
  }

  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Honeypot check for spam bots
    if (body.website || body.honeypot || body.hp) {
      return new Response(JSON.stringify({ success: true, count: 16 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 3. Strict Server-Side Input Validation & Sanitization
    const rawName = (body.name || 'there').trim();
    const rawEmail = (body.email || '').trim().toLowerCase();
    const rawRole = (body.role || 'Member').trim();
    const rawUtm = (body.utm_source || 'organic').trim();

    // Length constraints to prevent memory buffer abuse
    if (rawName.length > 80 || rawRole.length > 60 || rawUtm.length > 60) {
      return new Response(JSON.stringify({ error: 'Input exceeds maximum allowed length' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // RFC-compliant email verification
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
    if (!rawEmail || rawEmail.length > 120 || !emailRegex.test(rawEmail)) {
      return new Response(JSON.stringify({ error: 'Valid work or personal email address required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Sanitized values for template insertion
    const safeName = escapeHtml(rawName);
    const safeEmail = escapeHtml(rawEmail);
    const safeRole = escapeHtml(rawRole);
    const safeUtm = escapeHtml(rawUtm);

    const timestamp = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) + ' IST';
    const trackingId = `SCL-${Date.now().toString(36).toUpperCase()}`;

    const apiKey = getApiKey(env);

    // 4. MNC-Grade Transactional Confirmation Email (Stripe / OpenAI / Linear Standard)
    let welcomeSent = false;
    if (apiKey) {
      // Plain text part (Critical for SpamAssassin & Primary Inbox deliverability)
      const welcomeText = `Hi ${rawName},

Welcome to the Scalyth waitlist! Your spot has been confirmed.

Scalyth is building an autonomous intelligence layer for modern business — identifying operational bottlenecks in real time and orchestrating revenue workflows.

Registration Details:
• Name: ${rawName}
• Email: ${rawEmail}
• Role: ${rawRole}
• Reference ID: ${trackingId}

What to expect next:
We are onboarding users in progressive stages to ensure optimal reliability. As soon as access opens for your profile, we will send an invitation link directly to this email address.

If you have specific operational workflows you would like Scalyth to address, simply reply directly to this message.

Best regards,
The Scalyth Team
https://scalyth.tech

--
Scalyth Systems. All rights reserved.
You received this transactional update because you signed up at waitlist.scalyth.tech.
For data inquiries or removal requests, contact info@scalyth.tech.`;

      // Clean, elegant MNC HTML template (Primary Inbox optimized)
      const welcomeHtml = `
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Welcome to the Scalyth waitlist</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F4F5F7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B; -webkit-font-smoothing: antialiased; line-height: 1.6;">

  <table width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#F4F5F7" style="background-color: #F4F5F7; table-layout: fixed;">
    <tr>
      <td align="center" style="padding: 40px 16px 50px;">
        
        <!-- Main Card -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 14px; overflow: hidden; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);">
          
          <!-- Subtle Top Accent Bar -->
          <tr>
            <td style="height: 4px; background: #0F172A; background-image: linear-gradient(90deg, #0F172A 0%, #334155 60%, #10B981 100%); font-size: 0; line-height: 0;">&nbsp;</td>
          </tr>
          
          <!-- Inner Padding -->
          <tr>
            <td style="padding: 36px 32px 36px;">
              
              <!-- Brand Header -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 28px;">
                <tr>
                  <td align="left">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td width="30" height="30" align="center" bgcolor="#0F172A" style="border-radius: 6px; vertical-align: middle;">
                          <span style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 15px; font-weight: 800; color: #FFFFFF; line-height: 1;">S</span>
                        </td>
                        <td style="padding-left: 10px; vertical-align: middle;">
                          <span style="font-size: 14px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: #0F172A;">SCALYTH</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right">
                    <span style="display: inline-block; background-color: #ECFDF5; border: 1px solid #A7F3D0; color: #047857; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; padding: 4px 10px; border-radius: 999px;">Waitlist Confirmed</span>
                  </td>
                </tr>
              </table>

              <!-- Greeting & Main Message -->
              <h1 style="color: #0F172A; font-size: 24px; font-weight: 700; margin: 0 0 16px; letter-spacing: -0.02em; line-height: 1.25;">
                Welcome to the Scalyth waitlist
              </h1>

              <p style="margin: 0 0 16px; font-size: 15px; color: #334155;">
                Hi ${safeName},
              </p>

              <p style="margin: 0 0 20px; font-size: 15px; color: #334155;">
                You're officially on the list. Thank you for requesting early access to Scalyth.
              </p>

              <p style="margin: 0 0 24px; font-size: 15px; color: #334155;">
                Scalyth is building an autonomous intelligence layer for modern business — identifying operational bottlenecks in real time and orchestrating revenue workflows without human lag.
              </p>

              <!-- Registration Summary Box -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; margin: 0 0 24px; overflow: hidden;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="font-size: 13px;">
                      <tr>
                        <td width="130" style="padding: 5px 0; color: #64748B;">Registered Email:</td>
                        <td style="padding: 5px 0; color: #0F172A; font-weight: 500;">${safeEmail}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748B;">Role:</td>
                        <td style="padding: 5px 0; color: #0F172A; font-weight: 500;">${safeRole}</td>
                      </tr>
                      <tr>
                        <td style="padding: 5px 0; color: #64748B;">Reference ID:</td>
                        <td style="padding: 5px 0; color: #0F172A; font-family: ui-monospace, Menlo, monospace; font-weight: 600;">${trackingId}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- What to Expect Next -->
              <h2 style="font-size: 14px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; margin: 0 0 10px;">
                What happens next
              </h2>

              <p style="margin: 0 0 16px; font-size: 14px; color: #334155;">
                We are onboarding teams in sequential cohorts to ensure high reliability. When access opens for your profile, you will receive a direct invitation link at this email address.
              </p>

              <p style="margin: 0 0 28px; font-size: 14px; color: #334155;">
                If you have specific operational workflows you would like Scalyth to automate, simply reply directly to this message.
              </p>

              <!-- Clean Action Button -->
              <table border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 28px;">
                <tr>
                  <td>
                    <a href="https://scalyth.tech" target="_blank" style="display: inline-block; background-color: #0F172A; color: #FFFFFF; font-size: 13px; font-weight: 600; padding: 12px 24px; border-radius: 6px; text-decoration: none;">
                      Visit Scalyth &rarr;
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Sign-off Block -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="border-top: 1px solid #E2E8F0; padding-top: 20px; margin-top: 20px;">
                <tr>
                  <td>
                    <p style="margin: 0 0 2px; font-size: 14px; color: #64748B;">Best regards,</p>
                    <p style="margin: 0 0 2px; font-size: 14px; font-weight: 600; color: #0F172A;">The Scalyth Team</p>
                    <p style="margin: 0; font-size: 13px; color: #64748B;">
                      <a href="https://scalyth.tech" style="color: #2563EB; text-decoration: none;">scalyth.tech</a>
                    </p>
                  </td>
                </tr>
              </table>

            </td>
          </tr>
        </table>

        <!-- Corporate Footer -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 560px; margin-top: 24px;">
          <tr>
            <td align="center" style="font-size: 12px; color: #94A3B8; line-height: 1.5;">
              &copy; 2026 Scalyth Systems. All rights reserved.<br />
              You received this email because you registered on <a href="https://waitlist.scalyth.tech" style="color: #64748B; text-decoration: none;">waitlist.scalyth.tech</a>.<br />
              To update your details or request data deletion, contact <a href="mailto:info@scalyth.tech" style="color: #64748B; text-decoration: none;">info@scalyth.tech</a>.
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>

</body>
</html>
      `;

      // Helper function to send email via Resend with text + html multipart
      const sendViaResend = async (fromAddress, toAddress) => {
        return fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromAddress,
            to: Array.isArray(toAddress) ? toAddress : [toAddress],
            reply_to: 'info@scalyth.tech',
            subject: 'Welcome to the Scalyth waitlist',
            text: welcomeText,
            html: welcomeHtml,
          }),
        });
      };

      try {
        let res = await sendViaResend('Scalyth <welcome@scalyth.tech>', rawEmail);
        if (!res.ok) {
          res = await sendViaResend('Scalyth <onboarding@resend.dev>', rawEmail);
        }
        if (res.ok) {
          welcomeSent = true;
        }
      } catch (e) {
        console.error('Welcome email error:', e);
      }

      // Also send executive notification email to founder
      const leadText = `New Scalyth Waitlist Lead

Name: ${rawName}
Email: ${rawEmail}
Role: ${rawRole}
Traffic Source: ${rawUtm}
Submitted: ${timestamp}
Tracking ID: ${trackingId}

Reply directly to ${rawEmail} or review in the dashboard:
https://waitlist.scalyth.tech/dashboard`;

      const leadHtml = `
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>New Scalyth Waitlist Lead</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F4F5F7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B; -webkit-font-smoothing: antialiased; line-height: 1.55;">

  <table width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#F4F5F7" style="background-color: #F4F5F7; table-layout: fixed;">
    <tr>
      <td align="center" style="padding: 36px 16px 48px;">

        <!-- Main Card -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 14px; overflow: hidden; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);">

          <!-- Subtle Top Accent Bar -->
          <tr>
            <td style="height: 4px; background: #0F172A; background-image: linear-gradient(90deg, #0F172A 0%, #334155 60%, #10B981 100%); font-size: 0; line-height: 0;">&nbsp;</td>
          </tr>

          <tr>
            <td style="padding: 32px 32px 30px;">

              <!-- Brand Header -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 26px;">
                <tr>
                  <td align="left" style="vertical-align: middle;">
                    <table border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td width="30" height="30" align="center" bgcolor="#0F172A" style="border-radius: 7px; vertical-align: middle;">
                          <span style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 15px; font-weight: 800; color: #FFFFFF; line-height: 1;">S</span>
                        </td>
                        <td style="padding-left: 10px; vertical-align: middle;">
                          <span style="font-size: 13px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: #0F172A;">SCALYTH</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" style="vertical-align: middle;">
                    <span style="display: inline-block; background-color: #ECFDF5; border: 1px solid #A7F3D0; color: #047857; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; padding: 4px 10px; border-radius: 999px;">New Lead</span>
                  </td>
                </tr>
              </table>

              <!-- Hero Lead Identity -->
              <p style="margin: 0 0 6px; font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: #64748B;">
                Waitlist Registration
              </p>
              <h1 style="margin: 0 0 4px; font-size: 24px; font-weight: 700; color: #0F172A; letter-spacing: -0.02em; line-height: 1.25;">
                ${safeName}
              </h1>
              <p style="margin: 0 0 24px; font-size: 14px; color: #475569; font-weight: 500;">
                ${safeRole}
              </p>

              <!-- Structured Lead Details Table -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; margin: 0 0 24px; overflow: hidden;">
                <tr>
                  <td style="padding: 4px 20px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="font-size: 13px; border-collapse: collapse;">
                      <tr>
                        <td width="128" style="padding: 12px 0; color: #64748B; border-bottom: 1px solid #E2E8F0;">Email</td>
                        <td style="padding: 12px 0; color: #0F172A; font-weight: 500; border-bottom: 1px solid #E2E8F0;">
                          <a href="mailto:${safeEmail}" style="color: #2563EB; text-decoration: none;">${safeEmail}</a>
                        </td>
                      </tr>
                      <tr>
                        <td width="128" style="padding: 12px 0; color: #64748B; border-bottom: 1px solid #E2E8F0;">Role</td>
                        <td style="padding: 12px 0; color: #0F172A; font-weight: 500; border-bottom: 1px solid #E2E8F0;">${safeRole}</td>
                      </tr>
                      <tr>
                        <td width="128" style="padding: 12px 0; color: #64748B; border-bottom: 1px solid #E2E8F0;">Source</td>
                        <td style="padding: 12px 0; border-bottom: 1px solid #E2E8F0;">
                          <span style="display: inline-block; background-color: #EEF2F6; color: #334155; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; padding: 3px 8px; border-radius: 6px;">${safeUtm}</span>
                        </td>
                      </tr>
                      <tr>
                        <td width="128" style="padding: 12px 0; color: #64748B; border-bottom: 1px solid #E2E8F0;">Submitted</td>
                        <td style="padding: 12px 0; color: #334155; border-bottom: 1px solid #E2E8F0;">${timestamp}</td>
                      </tr>
                      <tr>
                        <td width="128" style="padding: 12px 0; color: #64748B;">Tracking ID</td>
                        <td style="padding: 12px 0; color: #0F172A; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px; font-weight: 600;">${trackingId}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Action Buttons -->
              <table border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="padding-right: 10px;">
                    <a href="mailto:${safeEmail}?subject=Re%3A%20Your%20Scalyth%20Early%20Access" style="display: inline-block; background-color: #0F172A; color: #FFFFFF; font-size: 13px; font-weight: 600; padding: 11px 20px; border-radius: 8px; text-decoration: none;">
                      Reply to Lead &rarr;
                    </a>
                  </td>
                  <td>
                    <a href="https://waitlist.scalyth.tech/dashboard" target="_blank" style="display: inline-block; background-color: #FFFFFF; color: #0F172A; border: 1px solid #CBD5E1; font-size: 13px; font-weight: 600; padding: 10px 18px; border-radius: 8px; text-decoration: none;">
                      Open Dashboard
                    </a>
                  </td>
                </tr>
              </table>

            </td>
          </tr>
        </table>

        <!-- Footer -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 560px; margin-top: 20px;">
          <tr>
            <td align="center" style="font-size: 11px; color: #94A3B8; line-height: 1.5;">
              Scalyth Internal Notification &bull; waitlist.scalyth.tech<br />
              Reference ${trackingId}
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>

</body>
</html>
      `;

      try {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'Scalyth <welcome@scalyth.tech>',
            to: ['scalyth@gmail.com', 'info@scalyth.tech'],
            reply_to: rawEmail,
            subject: `New Waitlist Lead: ${rawName} (${rawRole}) · ${trackingId}`,
            text: leadText,
            html: leadHtml,
          }),
        }).catch(() => {});
      } catch (e) {}
    }

    return new Response(JSON.stringify({ success: true, welcomeSent, name: safeName, role: safeRole, trackingId }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

export async function onRequestGet() {
  return new Response(
    JSON.stringify({
      status: 'active',
      cohort: 'Cohort 01',
      open: true,
    }),
    { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
  );
}
