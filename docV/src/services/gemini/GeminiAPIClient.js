/**
 * Gemini API Client
 * 
 * Low-level client for communicating with Google's Gemini Flash API
 * Handles authentication, HTTP requests, and response parsing
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import { ResponseParser } from './ResponseParser.js';

export class GeminiAPIClient {
    constructor(apiKey) {
        if (!apiKey) {
            throw new Error('Gemini API key is required');
        }
        
        this.apiKey = apiKey;
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.model = null;
        this.modelName = process.env.GEMINI_MODEL || 'gemini-3-flash-preview';
        this.timeout = parseInt(process.env.GEMINI_TIMEOUT) || 30000;
    }

    /**
     * Initialize the Gemini model
     */
    async initialize() {
        try {
            this.model = this.genAI.getGenerativeModel({ model: this.modelName });
            return true;
        } catch (error) {
            throw new Error(`Failed to initialize Gemini model: ${error.message}`);
        }
    }

    /**
     * Validate API key format
     */
    validateApiKey() {
        if (!this.apiKey || typeof this.apiKey !== 'string') {
            return false;
        }
        // Basic validation for Google API key format
        return this.apiKey.startsWith('AIza') && this.apiKey.length >= 35;
    }

    /**
     * Process document buffer and extract text
     * @param {Buffer} buffer - Document buffer
     * @param {string} mimeType - MIME type of the document
     * @returns {Promise<string>} - Extracted text
     */
    async processDocument(buffer, mimeType) {
        if (!this.model) {
            throw new Error('Gemini model not initialized. Call initialize() first.');
        }

        try {
            // Validate inputs
            if (!Buffer.isBuffer(buffer)) {
                throw new Error('Invalid buffer provided');
            }
            
            if (!mimeType || typeof mimeType !== 'string') {
                throw new Error('Invalid MIME type provided');
            }

            // Convert buffer to base64
            const base64Data = buffer.toString('base64');
            
            // Prepare the content for Gemini API
            const imagePart = {
                inlineData: {
                    data: base64Data,
                    mimeType: mimeType
                }
            };

            const prompt = "Extract all text from this document. Return only the text content without any formatting or additional commentary.";

            // Generate content using Gemini API with timeout
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), this.timeout);

            try {
                const result = await this.model.generateContent([prompt, imagePart]);
                const response = await result.response;
                
                // Validate response using ResponseParser
                if (!ResponseParser.validateResponse(response)) {
                    throw new Error('Invalid response from Gemini API');
                }
                
                // Extract text using ResponseParser
                const text = ResponseParser.extractText(response);
                
                clearTimeout(timeoutId);
                return text || '';
            } catch (error) {
                clearTimeout(timeoutId);
                
                // Handle specific Gemini API errors
                if (error.message.includes('API_KEY_INVALID')) {
                    throw new Error('Invalid Gemini API key');
                } else if (error.message.includes('RATE_LIMIT_EXCEEDED')) {
                    throw new Error('Gemini API rate limit exceeded');
                } else if (error.message.includes('QUOTA_EXCEEDED')) {
                    throw new Error('Gemini API quota exceeded');
                } else if (error.name === 'AbortError') {
                    throw new Error('Request timeout');
                }
                
                throw error;
            }
        } catch (error) {
            throw new Error(`Gemini API processing failed: ${error.message}`);
        }
    }

    /**
     * Generate content with custom prompt and image data
     * @param {string} base64Data - Base64 encoded image data
     * @param {string} prompt - Custom prompt for text extraction
     * @param {string} mimeType - MIME type of the image
     * @returns {Promise<string>} - Generated content
     */
    async generateContent(base64Data, prompt, mimeType) {
        if (!this.model) {
            throw new Error('Gemini model not initialized. Call initialize() first.');
        }

        try {
            const imagePart = {
                inlineData: {
                    data: base64Data,
                    mimeType: mimeType
                }
            };

            const result = await this.model.generateContent([prompt, imagePart]);
            const response = await result.response;
            
            // Validate and extract text using ResponseParser
            if (!ResponseParser.validateResponse(response)) {
                throw new Error('Invalid response from Gemini API');
            }
            
            return ResponseParser.extractText(response) || '';
        } catch (error) {
            throw new Error(`Gemini content generation failed: ${error.message}`);
        }
    }
}