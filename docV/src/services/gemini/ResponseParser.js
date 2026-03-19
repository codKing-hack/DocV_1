/**
 * Response Parser
 * 
 * Parse and extract text from Gemini API responses
 * Validates response structure and sanitizes text content
 */

export class ResponseParser {
    /**
     * Extract text from Gemini API response
     * @param {Object} geminiResponse - Raw Gemini API response
     * @returns {string} - Extracted text content
     */
    static extractText(geminiResponse) {
        try {
            if (!geminiResponse) {
                return '';
            }

            // Handle direct text response
            if (typeof geminiResponse === 'string') {
                return this.sanitizeText(geminiResponse);
            }

            // Handle Gemini API response structure
            if (geminiResponse.candidates && Array.isArray(geminiResponse.candidates)) {
                const candidate = geminiResponse.candidates[0];
                if (candidate && candidate.content && candidate.content.parts) {
                    const textParts = candidate.content.parts
                        .filter(part => part.text)
                        .map(part => part.text);
                    
                    return this.sanitizeText(textParts.join(' '));
                }
            }

            // Handle response object with text method
            if (typeof geminiResponse.text === 'function') {
                return this.sanitizeText(geminiResponse.text());
            }

            // Handle direct text property
            if (geminiResponse.text) {
                return this.sanitizeText(geminiResponse.text);
            }

            return '';
        } catch (error) {
            console.error('Error extracting text from Gemini response:', error.message);
            return '';
        }
    }

    /**
     * Validate Gemini API response structure
     * @param {Object} response - Gemini API response
     * @returns {boolean} - Whether response is valid
     */
    static validateResponse(response) {
        if (!response) {
            return false;
        }

        // Check for error responses
        if (response.error) {
            throw new Error(`Gemini API error: ${response.error.message || 'Unknown error'}`);
        }

        // Validate response structure
        if (response.candidates) {
            if (!Array.isArray(response.candidates) || response.candidates.length === 0) {
                return false;
            }

            const candidate = response.candidates[0];
            if (!candidate || !candidate.content) {
                return false;
            }

            // Check for safety blocks
            if (candidate.finishReason === 'SAFETY') {
                throw new Error('Content was blocked due to safety concerns');
            }

            return true;
        }

        // Handle other response formats
        return typeof response === 'string' || 
               (response.text && typeof response.text === 'string') ||
               (typeof response.text === 'function');
    }

    /**
     * Sanitize and clean extracted text
     * @param {string} text - Raw extracted text
     * @returns {string} - Cleaned text
     */
    static sanitizeText(text) {
        if (!text || typeof text !== 'string') {
            return '';
        }

        // Remove excessive whitespace and normalize line breaks
        let cleaned = text
            .replace(/\r\n/g, '\n')  // Normalize line endings
            .replace(/\r/g, '\n')    // Convert remaining \r to \n
            .replace(/\n{3,}/g, '\n\n')  // Limit consecutive line breaks
            .replace(/[ \t]{2,}/g, ' ')  // Collapse multiple spaces/tabs
            .trim();

        // Remove common OCR artifacts
        cleaned = cleaned
            .replace(/[^\x20-\x7E\n]/g, '')  // Remove non-printable characters except newlines
            .replace(/\|{2,}/g, ' ')         // Replace multiple pipes with space
            .replace(/_{3,}/g, ' ')          // Replace multiple underscores with space
            .replace(/\.{4,}/g, '...')       // Limit consecutive dots
            .replace(/\s+\n/g, '\n')         // Remove trailing spaces before newlines
            .replace(/\n\s+/g, '\n');        // Remove leading spaces after newlines

        return cleaned;
    }

    /**
     * Extract confidence score from Gemini response (if available)
     * @param {Object} geminiResponse - Gemini API response
     * @returns {number} - Confidence score (0-1) or null if not available
     */
    static extractConfidence(geminiResponse) {
        try {
            if (geminiResponse.candidates && geminiResponse.candidates[0]) {
                const candidate = geminiResponse.candidates[0];
                
                // Check for safety ratings as confidence indicator
                if (candidate.safetyRatings && Array.isArray(candidate.safetyRatings)) {
                    const avgConfidence = candidate.safetyRatings
                        .filter(rating => rating.probability)
                        .reduce((sum, rating, _, arr) => {
                            const probMap = {
                                'NEGLIGIBLE': 0.9,
                                'LOW': 0.7,
                                'MEDIUM': 0.5,
                                'HIGH': 0.3
                            };
                            return sum + (probMap[rating.probability] || 0.5);
                        }, 0) / candidate.safetyRatings.length;
                    
                    return avgConfidence || null;
                }
            }
            
            return null;
        } catch (error) {
            return null;
        }
    }

    /**
     * Check if response indicates successful processing
     * @param {Object} geminiResponse - Gemini API response
     * @returns {boolean} - Whether processing was successful
     */
    static isSuccessfulResponse(geminiResponse) {
        try {
            if (!geminiResponse) return false;
            
            if (geminiResponse.candidates && geminiResponse.candidates[0]) {
                const candidate = geminiResponse.candidates[0];
                return candidate.finishReason === 'STOP' || 
                       candidate.finishReason === 'MAX_TOKENS';
            }
            
            return typeof geminiResponse === 'string' || 
                   (geminiResponse.text && geminiResponse.text.length > 0);
        } catch (error) {
            return false;
        }
    }
}