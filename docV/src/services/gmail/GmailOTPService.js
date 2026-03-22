/**
 * Gmail OTP Service
 * Sends OTP emails via Nodemailer using Gmail + App Password.
 *
 * Setup in .env:
 *   GMAIL_EMAIL=your-email@gmail.com
 *   GMAIL_APP_PASSWORD=abcd efgh ijkl mnop   (16-char App Password, spaces ok)
 *
 * How to get an App Password:
 *   Google Account → Security → 2-Step Verification → App Passwords → Generate
 */

import nodemailer from 'nodemailer';

export class GmailOTPService {
    constructor() {
        this.transporter = null;
        this.otpStore = new Map();
        this.initialized = false;
    }

    async initialize() {
        try {
            if (!process.env.GMAIL_EMAIL || !process.env.GMAIL_APP_PASSWORD) {
                throw new Error(
                    'Missing GMAIL_EMAIL or GMAIL_APP_PASSWORD in .env file. ' +
                    'Generate a 16-char App Password at: ' +
                    'Google Account → Security → 2-Step Verification → App Passwords'
                );
            }

            // Create the transporter — this is the code from the snippet, adapted for the project
            this.transporter = nodemailer.createTransport({
                service: 'gmail',
                auth: {
                    user: process.env.GMAIL_EMAIL,
                    pass: process.env.GMAIL_APP_PASSWORD   // 16-char App Password
                }
            });

            // Verify connection
            await this.transporter.verify();

            this.initialized = true;
            console.log(`✅ Gmail OTP Service ready (sending from ${process.env.GMAIL_EMAIL})`);
            return true;
        } catch (error) {
            console.error('❌ Gmail OTP Service init error:', error.message);
            this.initialized = false;
            throw error;
        }
    }

    // ─── OTP logic ────────────────────────────────────────────────

    generateOTP() {
        return Math.floor(100000 + Math.random() * 900000).toString();
    }

    storeOTP(email, otp) {
        const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes
        this.otpStore.set(email, { otp, expiresAt, attempts: 0 });
        setTimeout(() => this.otpStore.delete(email), 5 * 60 * 1000);
    }

    verifyOTP(email, providedOTP) {
        const stored = this.otpStore.get(email);
        if (!stored)                        return { success: false, message: 'OTP not found or expired' };
        if (Date.now() > stored.expiresAt)  { this.otpStore.delete(email); return { success: false, message: 'OTP has expired' }; }
        if (stored.attempts >= 3)           { this.otpStore.delete(email); return { success: false, message: 'Too many failed attempts. Please request a new OTP.' }; }
        if (stored.otp !== providedOTP)     { stored.attempts++; return { success: false, message: 'Invalid OTP' }; }

        this.otpStore.delete(email);
        return { success: true, message: 'OTP verified successfully' };
    }

    // ─── Email sending ────────────────────────────────────────────

    async sendOTP(email, type = 'signup') {
        if (!this.initialized) throw new Error('Gmail OTP Service not initialized');

        const otp = this.generateOTP();
        this.storeOTP(email, otp);

        const subject = type === 'signup'
            ? 'Verify Your Email – Document Verification Portal'
            : 'Sign-In Verification – Document Verification Portal';

        const mailOptions = {
            from: `"Document Verification Portal" <${process.env.GMAIL_EMAIL}>`,
            to: email,
            subject,
            text: `Your OTP is: ${otp}\n\nThis code expires in 5 minutes. Do not share it with anyone.`,
            html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: Arial, sans-serif; background: #f8fafc; margin: 0; padding: 0; }
    .wrap { max-width: 600px; margin: 30px auto; background: #fff; border-radius: 8px; overflow: hidden; }
    .header { background: linear-gradient(135deg,#1e40af,#3b82f6); padding: 36px 24px; text-align: center; }
    .header h1 { color: #fff; margin: 0; font-size: 24px; }
    .body { padding: 36px 30px; }
    .otp-box { background: #f1f5f9; border: 2px dashed #3b82f6; border-radius: 10px; padding: 28px; text-align: center; margin: 28px 0; }
    .otp-code { font-size: 42px; font-weight: bold; color: #1e40af; letter-spacing: 10px; }
    .warning { background: #fef3c7; border-left: 4px solid #f59e0b; padding: 14px; border-radius: 4px; margin-top: 20px; }
    .footer { background: #f8fafc; text-align: center; color: #94a3b8; font-size: 12px; padding: 18px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="header"><h1>🔐 Email Verification</h1></div>
    <div class="body">
      <p>You're ${type === 'signup' ? 'creating a new account' : 'signing in'} on the Document Verification Portal. Use the code below:</p>
      <div class="otp-box">
        <p style="margin:0;color:#64748b;font-size:14px;">Your verification code</p>
        <div class="otp-code">${otp}</div>
        <p style="margin:4px 0 0;color:#64748b;font-size:13px;">Expires in <strong>5 minutes</strong></p>
      </div>
      <div class="warning"><strong>Security Notice:</strong> Never share this code. We will never ask for it.</div>
      <p style="margin-top:20px;">If you didn't request this, please ignore this email.</p>
    </div>
    <div class="footer">© 2026 Document Verification Portal &nbsp;|&nbsp; Automated message — do not reply</div>
  </div>
</body>
</html>`
        };

        // Same pattern as the snippet: transporter.sendMail(...)
        const info = await this.transporter.sendMail(mailOptions);
        console.log(`✅ OTP sent to ${email} | messageId: ${info.messageId}`);
        return { success: true, messageId: info.messageId, message: 'OTP sent successfully' };
    }

    // ─── Status ───────────────────────────────────────────────────

    isReady() { return this.initialized && !!this.transporter; }

    getStatus() {
        return {
            initialized: this.initialized,
            ready: this.isReady()
        };
    }
}