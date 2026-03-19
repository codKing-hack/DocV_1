import React, { useState, useEffect } from 'react';

interface OTPServiceStatus {
  otpServiceReady: boolean;
  initialized: boolean;
  hasCredentials: boolean;
  hasGmailAPI: boolean;
  ready: boolean;
  needsSetup: boolean;
}

const GmailSetup: React.FC = () => {
  const [status, setStatus] = useState<OTPServiceStatus | null>(null);
  const [authUrl, setAuthUrl] = useState<string>('');
  const [authCode, setAuthCode] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string>('');

  useEffect(() => {
    checkStatus();
  }, []);

  const checkStatus = async () => {
    try {
      const response = await fetch('/api/otp/status');
      const data = await response.json();
      setStatus(data);
    } catch (error) {
      console.error('Failed to check status:', error);
    }
  };

  const getAuthUrl = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/gmail/auth');
      const data = await response.json();
      setAuthUrl(data.authUrl);
      setMessage('Authorization URL generated. Click the link below to authorize Gmail access.');
    } catch (error) {
      setMessage('Failed to get authorization URL');
    } finally {
      setLoading(false);
    }
  };

  const setCredentials = async () => {
    if (!authCode.trim()) {
      setMessage('Please enter the authorization code');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/gmail/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: authCode.trim() })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        setMessage('Gmail authorization successful! OTP service is now ready.');
        setAuthCode('');
        setAuthUrl('');
        await checkStatus();
      } else {
        setMessage(data.message || 'Authorization failed');
      }
    } catch (error) {
      setMessage('Failed to set authorization code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="bg-white rounded-lg shadow-lg p-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-6">Gmail OTP Service Setup</h1>
        
        {/* Status Section */}
        <div className="mb-8">
          <h2 className="text-xl font-semibold text-gray-800 mb-4">Service Status</h2>
          {status ? (
            <div className="grid grid-cols-2 gap-4">
              <div className={`p-4 rounded-lg ${status.otpServiceReady ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
                <div className="flex items-center">
                  <div className={`w-3 h-3 rounded-full mr-3 ${status.otpServiceReady ? 'bg-green-500' : 'bg-red-500'}`}></div>
                  <span className="font-medium">OTP Service</span>
                </div>
                <p className="text-sm text-gray-600 mt-1">
                  {status.otpServiceReady ? 'Ready' : 'Not Ready'}
                </p>
              </div>
              
              <div className={`p-4 rounded-lg ${status.initialized ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
                <div className="flex items-center">
                  <div className={`w-3 h-3 rounded-full mr-3 ${status.initialized ? 'bg-green-500' : 'bg-red-500'}`}></div>
                  <span className="font-medium">Initialized</span>
                </div>
                <p className="text-sm text-gray-600 mt-1">
                  {status.initialized ? 'Yes' : 'No'}
                </p>
              </div>
              
              <div className={`p-4 rounded-lg ${status.hasCredentials ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
                <div className="flex items-center">
                  <div className={`w-3 h-3 rounded-full mr-3 ${status.hasCredentials ? 'bg-green-500' : 'bg-red-500'}`}></div>
                  <span className="font-medium">Has Credentials</span>
                </div>
                <p className="text-sm text-gray-600 mt-1">
                  {status.hasCredentials ? 'Yes' : 'No'}
                </p>
              </div>
              
              <div className={`p-4 rounded-lg ${status.hasGmailAPI ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
                <div className="flex items-center">
                  <div className={`w-3 h-3 rounded-full mr-3 ${status.hasGmailAPI ? 'bg-green-500' : 'bg-red-500'}`}></div>
                  <span className="font-medium">Gmail API</span>
                </div>
                <p className="text-sm text-gray-600 mt-1">
                  {status.hasGmailAPI ? 'Connected' : 'Not Connected'}
                </p>
              </div>
            </div>
          ) : (
            <div className="text-center py-4">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
              <p className="text-gray-600 mt-2">Loading status...</p>
            </div>
          )}
        </div>

        {/* Setup Section */}
        {status && !status.otpServiceReady && (
          <div className="mb-8">
            <h2 className="text-xl font-semibold text-gray-800 mb-4">Setup Gmail Authorization</h2>
            
            <div className="space-y-6">
              {/* Step 1: Get Authorization URL */}
              <div className="border border-gray-200 rounded-lg p-6">
                <h3 className="text-lg font-medium text-gray-900 mb-3">Step 1: Get Authorization URL</h3>
                <button
                  onClick={getAuthUrl}
                  disabled={loading}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded-lg disabled:opacity-50"
                >
                  {loading ? 'Generating...' : 'Generate Authorization URL'}
                </button>
                
                {authUrl && (
                  <div className="mt-4">
                    <p className="text-sm text-gray-600 mb-2">Click the link below to authorize Gmail access:</p>
                    <a
                      href={authUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block bg-green-600 hover:bg-green-700 text-white font-medium py-2 px-4 rounded-lg"
                    >
                      Authorize Gmail Access
                    </a>
                  </div>
                )}
              </div>

              {/* Step 2: Enter Authorization Code */}
              <div className="border border-gray-200 rounded-lg p-6">
                <h3 className="text-lg font-medium text-gray-900 mb-3">Step 2: Enter Authorization Code</h3>
                <p className="text-sm text-gray-600 mb-4">
                  After authorizing, copy the code from the redirect URL and paste it below:
                </p>
                
                <div className="flex gap-3">
                  <input
                    type="text"
                    value={authCode}
                    onChange={(e) => setAuthCode(e.target.value)}
                    placeholder="Paste authorization code here..."
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                  <button
                    onClick={setCredentials}
                    disabled={loading || !authCode.trim()}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded-lg disabled:opacity-50"
                  >
                    {loading ? 'Setting...' : 'Set Credentials'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Success Message */}
        {status && status.otpServiceReady && (
          <div className="mb-8">
            <div className="bg-green-50 border border-green-200 rounded-lg p-6">
              <div className="flex items-center">
                <svg className="w-6 h-6 text-green-600 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                </svg>
                <div>
                  <h3 className="text-lg font-medium text-green-900">Gmail OTP Service is Ready!</h3>
                  <p className="text-green-700 mt-1">
                    Users can now receive OTP verification emails for signup and signin.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Message Display */}
        {message && (
          <div className="mb-6">
            <div className={`p-4 rounded-lg ${message.includes('successful') || message.includes('Ready') ? 'bg-green-50 border border-green-200 text-green-800' : 'bg-yellow-50 border border-yellow-200 text-yellow-800'}`}>
              {message}
            </div>
          </div>
        )}

        {/* Refresh Button */}
        <div className="flex justify-between items-center">
          <button
            onClick={checkStatus}
            className="bg-gray-600 hover:bg-gray-700 text-white font-medium py-2 px-4 rounded-lg"
          >
            Refresh Status
          </button>
          
          <div className="text-sm text-gray-500">
            Last updated: {new Date().toLocaleTimeString()}
          </div>
        </div>
      </div>
    </div>
  );
};

export default GmailSetup;