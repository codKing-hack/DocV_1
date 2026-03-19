/**
 * Gemini Error Handler
 * 
 * Comprehensive error handling and fallback mechanisms for Gemini API
 * Handles various error conditions, retry logic, and API key sanitization
 */

export class GeminiErrorHandler {
    static RETRY_CONFIG = {
        maxRetries: parseInt(process.env.GEMINI_MAX_RETRIES) || 3,
        baseDelay: 1000, // 1 second
        maxDelay: 10000, // 10 seconds
        backoffFactor: 2,
        retryableErrors: [
            'NETWORK_ERROR',
            'TIMEOUT', 
            'RATE_LIMIT',
            'TEMPORARY_FAILURE',
            'ECONNRESET',
            'ENOTFOUND',
            'ETIMEDOUT'
        ]
    };

    /**
     * Handle API errors and return appropriate user-friendly messages
     * @param {Error} error - The error object
     * @returns {Object} - Formatted error response
     */
    static handleAPIError(error) {
        const sanitizedError = this.sanitizeErrorForLogging(error);
        const userMessage = this.createUserFriendlyMessage(error);
        
        let statusCode = 500;
        
        // Determine appropriate status code based on error type
        if (error.message.includes('API key') || error.message.includes('authentication')) {
            statusCode = 401;
        } else if (error.message.includes('rate limit') || error.message.includes('quota')) {
            statusCode = 429;
        } else if (error.message.includes('format') || error.message.includes('size')) {
            statusCode = 400;
        } else if (error.message.includes('too large')) {
            statusCode = 413;
        }

        return {
            message: userMessage,
            error: sanitizedError,
            status: statusCode,
            retryable: this.shouldRetry(error)
        };
    }

    /**
     * Create user-friendly error messages
     * @param {Error} error - The error object
     * @returns {string} - User-friendly error message
     */
    static createUserFriendlyMessage(error) {
        const errorMessage = error.message.toLowerCase();

        // Authentication errors
        if (errorMessage.includes('api key') || errorMessage.includes('authentication')) {
            return 'OCR service configuration error. Please contact support.';
        }

        // Rate limiting errors
        if (errorMessage.includes('rate limit') || errorMessage.includes('quota')) {
            return 'OCR service temporarily unavailable. Please try again in a few minutes.';
        }

        // Network errors
        if (errorMessage.includes('network') || errorMessage.includes('timeout') || 
            errorMessage.includes('econnreset') || errorMessage.includes('enotfound')) {
            return 'OCR processing failed due to network issues. Please try again.';
        }

        // Document format errors
        if (errorMessage.includes('format') || errorMessage.includes('mime')) {
            return 'Document format not supported. Please upload JPEG, PNG, or PDF files.';
        }

        // Document size errors
        if (errorMessage.includes('too large') || errorMessage.includes('size')) {
            return 'Document size too large. Please upload files smaller than 20MB.';
        }

        // Generic processing errors
        return 'OCR processing failed. Please ensure the document is clear and readable.';
    }

    /**
     * Determine if an error should trigger a retry
     * @param {Error} error - The error object
     * @returns {boolean} - Whether the error is retryable
     */
    static shouldRetry(error) {
        const errorMessage = error.message.toLowerCase();
        
        return this.RETRY_CONFIG.retryableErrors.some(retryableError => 
            errorMessage.includes(retryableError.toLowerCase())
        );
    }

    /**
     * Sanitize error messages to prevent API key leakage
     * @param {Error} error - The error object
     * @returns {string} - Sanitized error message
     */
    static sanitizeErrorForLogging(error) {
        let sanitized = error.message || 'Unknown error';
        
        // Remove any potential API keys (pattern: AIza followed by alphanumeric characters)
        sanitized = sanitized.replace(/AIza[A-Za-z0-9_-]{35,}/g, '[API_KEY_REDACTED]');
        
        // Remove any other sensitive patterns
        sanitized = sanitized.replace(/key[=:]\s*[A-Za-z0-9_-]{20,}/gi, 'key=[REDACTED]');
        sanitized = sanitized.replace(/token[=:]\s*[A-Za-z0-9_-]{20,}/gi, 'token=[REDACTED]');
        
        return sanitized;
    }

    /**
     * Implement exponential backoff retry logic
     * @param {Function} operation - The operation to retry
     * @param {number} attempt - Current attempt number (0-based)
     * @returns {Promise} - Promise that resolves when operation succeeds or max retries reached
     */
    static async retryWithBackoff(operation, attempt = 0) {
        try {
            return await operation();
        } catch (error) {
            if (attempt >= this.RETRY_CONFIG.maxRetries || !this.shouldRetry(error)) {
                throw error;
            }

            const delay = Math.min(
                this.RETRY_CONFIG.baseDelay * Math.pow(this.RETRY_CONFIG.backoffFactor, attempt),
                this.RETRY_CONFIG.maxDelay
            );

            console.log(`Retrying operation in ${delay}ms (attempt ${attempt + 1}/${this.RETRY_CONFIG.maxRetries})`);
            
            await new Promise(resolve => setTimeout(resolve, delay));
            return this.retryWithBackoff(operation, attempt + 1);
        }
    }

    /**
     * Log error with sanitization
     * @param {Error} error - The error to log
     * @param {string} context - Additional context for the error
     */
    static logError(error, context = '') {
        const sanitizedMessage = this.sanitizeErrorForLogging(error);
        console.error(`[Gemini OCR Error] ${context}: ${sanitizedMessage}`);
        
        // Log stack trace only in development
        if (process.env.NODE_ENV === 'development') {
            console.error(error.stack);
        }
    }
}