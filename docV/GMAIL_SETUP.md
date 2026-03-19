# Gmail OTP Service Setup Guide

This guide will help you set up Gmail API integration for OTP (One-Time Password) email sending.

## Prerequisites

1. ✅ Gmail API credentials are already configured in `credentials.json`
2. ✅ Required npm packages are installed (`googleapis`, `nodemailer`)

## Setup Steps

### Step 1: Start the Server

```bash
npm start
```

### Step 2: Get Gmail Authorization

1. **Open your browser** and go to: `http://localhost:3000`

2. **Open browser developer tools** (F12) and go to the Console tab

3. **Run this command** in the console to get the authorization URL:
   ```javascript
   fetch('/api/gmail/auth')
     .then(r => r.json())
     .then(data => {
       console.log('Visit this URL to authorize Gmail access:');
       console.log(data.authUrl);
       window.open(data.authUrl, '_blank');
     });
   ```

4. **Follow the authorization flow**:
   - Sign in with your Gmail account
   - Grant permissions to send emails
   - Copy the authorization code from the redirect URL

5. **Set the authorization code** by running this in the console:
   ```javascript
   fetch('/api/gmail/callback', {
     method: 'POST',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify({ code: 'PASTE_YOUR_CODE_HERE' })
   })
   .then(r => r.json())
   .then(data => console.log(data));
   ```

### Step 3: Verify Setup

Check if the OTP service is ready:
```javascript
fetch('/api/otp/status')
  .then(r => r.json())
  .then(data => console.log('OTP Service Status:', data));
```

You should see `otpServiceReady: true` in the response.

## How It Works

### New Authentication Flow

1. **Sign Up Process**:
   - User enters: Full Name, Email, Phone, Password
   - System sends OTP to email via Gmail API
   - User enters 6-digit OTP code
   - Account is created and email is verified

2. **Sign In Process**:
   - User enters: Email, Password
   - System validates credentials
   - System sends OTP to email via Gmail API
   - User enters 6-digit OTP code
   - User is signed in

### Security Features

- ✅ **OTP Expiration**: Codes expire after 5 minutes
- ✅ **Attempt Limiting**: Maximum 3 attempts per OTP
- ✅ **Email Verification**: All accounts require email verification
- ✅ **Session Management**: Temporary sessions for OTP flow
- ✅ **Professional Emails**: HTML-formatted OTP emails

### API Endpoints

- `GET /api/gmail/auth` - Get Gmail authorization URL
- `POST /api/gmail/callback` - Set Gmail authorization code
- `GET /api/otp/status` - Check OTP service status
- `POST /api/auth/request-signup-otp` - Request signup OTP
- `POST /api/auth/verify-signup-otp` - Verify signup OTP
- `POST /api/auth/request-signin-otp` - Request signin OTP
- `POST /api/auth/verify-signin-otp` - Verify signin OTP

## Troubleshooting

### Issue: "OTP service not available"
- **Solution**: Complete the Gmail OAuth2 setup steps above

### Issue: "Gmail authorization failed"
- **Solution**: Make sure you're using the correct Google account and granting all permissions

### Issue: "OTP not received"
- **Solution**: Check spam folder, verify email address, ensure Gmail API quotas are not exceeded

### Issue: "Invalid OTP"
- **Solution**: Make sure to enter the 6-digit code exactly as received, check expiration time

## Files Created/Modified

### New Files:
- `src/services/gmail/GmailOTPService.js` - Gmail OTP service implementation
- `src/services/gmail/index.js` - Gmail services export
- `credentials.json` - Gmail API credentials
- `token.json` - Gmail OAuth2 tokens (created automatically)

### Modified Files:
- `server.js` - Added OTP routes and Gmail service initialization
- `package.json` - Added googleapis and nodemailer dependencies
- `src/components/auth/AuthenticationPage.tsx` - Updated UI for OTP flow

## Security Notes

- 🔒 **Never commit `token.json`** to version control
- 🔒 **Keep `credentials.json` secure** and don't expose client_secret
- 🔒 **Use HTTPS in production** for OAuth2 redirects
- 🔒 **Monitor Gmail API quotas** to prevent service disruption

## Production Deployment

For production deployment:

1. **Update redirect URIs** in Google Cloud Console to match your domain
2. **Use environment variables** for sensitive credentials
3. **Implement Redis** for OTP storage instead of in-memory storage
4. **Set up monitoring** for Gmail API quota usage
5. **Configure proper CORS** settings for your domain

The OTP system is now ready to use! Users will receive professional-looking verification emails for both signup and signin processes.