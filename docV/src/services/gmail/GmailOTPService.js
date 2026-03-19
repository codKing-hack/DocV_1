/**
 * Gmail OTP Service
 * 
 * Handles OTP generation and email sending via Nodemailer
 */

import nodemailer from 'nodemailer';

export class GmailOTPService {
    constructor() {
        this.transporter = null;
        this.otpStore = new Map(); // In-memory OTP storage (use Redis in production)
        this.initialized = false;
    }

    /**
     * Initialize Nodemailer client
     */
    async initialize() {
        try {
            // Check if environment variables are set
            if (!process.env.GMAIL_EMAIL || !process.env.GMAIL_APP_PASSWORD) {
                console.warn('⚠️ GMAIL_EMAIL or GMAIL_APP_PASSWORD not set in .env');
                console.warn('⚠️ Gmail OTP Service will fail to send emails if not configured properly.');
            }

            this.transporter = nodemailer.createTransport({
                service: 'gmail',
                auth: {
                    user: process.env.GMAIL_EMAIL,
                    pass: process.env.GMAIL_APP_PASSWORD
                }
            });

            this.initialized = true;
            console.log('✅ Gmail OTP Service initialized successfully with Nodemailer');
            return true;
        } catch (error) {
            console.error('❌ Error initializing Gmail OTP Service:', error.message);
            this.initialized = false;
            throw error;
        }
    }

    /**
     * Generate a 6-digit OTP
     */
    generateOTP() {
        return Math.floor(100000 + Math.random() * 900000).toString();
    }

    /**
     * Store OTP with expiration (5 minutes)
     */
    storeOTP(email, otp) {
        const expirationTime = Date.now() + (5 * 60 * 1000); // 5 minutes
        this.otpStore.set(email, {
            otp,
            expiresAt: expirationTime,
            attempts: 0
        });
        
        // Clean up expired OTPs
        setTimeout(() => {
            this.otpStore.delete(email);
        }, 5 * 60 * 1000);
    }

    /**
     * Verify OTP
     */
    verifyOTP(email, providedOTP) {
        const storedData = this.otpStore.get(email);
        
        if (!storedData) {
            return { success: false, message: 'OTP not found or expired' };
        }
        
        if (Date.now() > storedData.expiresAt) {
            this.otpStore.delete(email);
            return { success: false, message: 'OTP has expired' };
        }
        
        if (storedData.attempts >= 3) {
            this.otpStore.delete(email);
            return { success: false, message: 'Too many failed attempts' };
        }
        
        if (storedData.otp !== providedOTP) {
            storedData.attempts++;
            return { success: false, message: 'Invalid OTP' };
        }
        
        // OTP is valid
        this.otpStore.delete(email);
        return { success: true, message: 'OTP verified successfully' };
    }

    /**
     * Send OTP email
     */
    async sendOTP(email, type = 'signup') {
        if (!this.initialized) {
            throw new Error('Gmail OTP Service not initialized');
        }

        try {
            const otp = this.generateOTP();
            this.storeOTP(email, otp);

            const subject = type === 'signup' ? 
                'Verify Your Email - Document Verification Portal' : 
                'Sign In Verification - Document Verification Portal';

            const htmlBody = `
                <!DOCTYPE html>
                <html>
                <head>
                    <meta charset="utf-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <title>Email Verification</title>
                    <style>
                        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 0; background-color: #f8fafc; }
                        .container { max-width: 600px; margin: 0 auto; background-color: white; }
                        .header { background: linear-gradient(135deg, #1e40af 0%, #3b82f6 100%); padding: 40px 20px; text-align: center; }
                        .header h1 { color: white; margin: 0; font-size: 28px; font-weight: bold; }
                        .content { padding: 40px 20px; }
                        .otp-box { background-color: #f1f5f9; border: 2px dashed #3b82f6; border-radius: 12px; padding: 30px; text-align: center; margin: 30px 0; }
                        .otp-code { font-size: 36px; font-weight: bold; color: #1e40af; letter-spacing: 8px; margin: 10px 0; }
                        .footer { background-color: #f8fafc; padding: 20px; text-align: center; color: #64748b; font-size: 14px; }
                        .warning { background-color: #fef3c7; border-left: 4px solid #f59e0b; padding: 15px; margin: 20px 0; }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <div class="header">
                            <h1>🔐 Email Verification</h1>
                        </div>
                        <div class="content">
                            <h2>Hello!</h2>
                            <p>You're ${type === 'signup' ? 'creating a new account' : 'signing in'} to the Document Verification Portal. Please use the verification code below to complete the process:</p>
                            
                            <div class="otp-box">
                                <p style="margin: 0; color: #64748b; font-size: 14px;">Your verification code is:</p>
                                <div class="otp-code">${otp}</div>
                                <p style="margin: 0; color: #64748b; font-size: 14px;">This code expires in 5 minutes</p>
                            </div>
                            
                            <div class="warning">
                                <strong>Security Notice:</strong> Never share this code with anyone. Our team will never ask for your verification code.
                            </div>
                            
                            <p>If you didn't request this verification, please ignore this email.</p>
                        </div>
                        <div class="footer">
                            <p>© 2026 Document Verification Portal. All rights reserved.</p>
                            <p>This is an automated message, please do not reply to this email.</p>
                        </div>
                    </div>
                </body>
                </html>
            `;

            const mailOptions = {
                from: process.env.GMAIL_EMAIL || '"Document Verification Portal" <no-reply@example.com>',
                to: email,
                subject: subject,
                html: htmlBody
            };

            const info = await this.transporter.sendMail(mailOptions);
            
            console.log(`✅ OTP email sent successfully to ${email}`);
            return {
                success: true,
                messageId: info.messageId,
                message: 'OTP sent successfully'
            };

        } catch (error) {
            console.error('❌ Error sending OTP email:', error.message);
            throw new Error(`Failed to send OTP: ${error.message}`);
        }
    }

    /**
     * Check if service is ready
     */
    isReady() {
        return this.initialized && this.transporter;
    }

    /**
     * Get service status
     */
    getStatus() {
        return {
            initialized: this.initialized,
            ready: this.isReady()
        };
    }
}