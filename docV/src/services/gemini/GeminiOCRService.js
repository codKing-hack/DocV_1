/**
 * Gemini OCR Service
 * 
 * Main service class that replaces Tesseract.js functionality
 * Provides the same interface as the previous Tesseract worker
 */

import { GeminiAPIClient } from './GeminiAPIClient.js';
import { GeminiErrorHandler } from './GeminiErrorHandler.js';

export class GeminiOCRService {
    constructor(apiKey) {
        this.apiClient = new GeminiAPIClient(apiKey);
        this.ready = false;
        this.supportedMimeTypes = [
            'image/jpeg',
            'image/jpg', 
            'image/png',
            'image/gif',
            'image/webp',
            'application/pdf'
        ];
        this.maxFileSize = 20 * 1024 * 1024; // 20MB limit
        
        // Performance and concurrency tracking
        this.stats = {
            totalRequests: 0,
            successfulRequests: 0,
            failedRequests: 0,
            averageProcessingTime: 0,
            concurrentRequests: 0,
            maxConcurrentRequests: 0
        };
        
        // Concurrency control
        this.maxConcurrentRequests = parseInt(process.env.GEMINI_MAX_CONCURRENT) || 5;
        this.requestQueue = [];
        this.activeRequests = new Set();
    }

    /**
     * Initialize the OCR service
     * @returns {Promise<boolean>} - Success status
     */
    async initialize() {
        try {
            if (!this.apiClient.validateApiKey()) {
                throw new Error('Invalid Gemini API key format');
            }

            await this.apiClient.initialize();
            this.ready = true;
            console.log('✅ Gemini OCR Service initialized successfully');
            return true;
        } catch (error) {
            GeminiErrorHandler.logError(error, 'Service initialization');
            this.ready = false;
            throw error;
        }
    }

    /**
     * Check if the service is ready
     * @returns {boolean} - Ready status
     */
    isReady() {
        return this.ready;
    }

    /**
     * Extract text from document buffer (main interface matching Tesseract)
     * @param {Buffer} documentBuffer - The document buffer
     * @param {string} originalName - Original filename for MIME type detection
     * @returns {Promise<Object>} - Result object with data.text property (Tesseract compatible)
     */
    async extractText(documentBuffer, originalName = '') {
        if (!this.ready) {
            throw new Error('Gemini OCR Service is not ready. Call initialize() first.');
        }

        const startTime = Date.now();
        const requestId = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        try {
            // Update stats
            this.stats.totalRequests++;
            this.stats.concurrentRequests++;
            this.stats.maxConcurrentRequests = Math.max(
                this.stats.maxConcurrentRequests, 
                this.stats.concurrentRequests
            );
            
            this.activeRequests.add(requestId);

            // Check concurrency limit
            if (this.activeRequests.size > this.maxConcurrentRequests) {
                await this.waitForSlot();
            }

            // Validate document buffer
            this.validateDocumentBuffer(documentBuffer);
            
            // Detect MIME type
            const mimeType = this.detectMimeType(documentBuffer, originalName);
            
            // Validate MIME type
            this.validateMimeType(mimeType);
            
            // Validate file size
            this.validateFileSize(documentBuffer);

            // Process document with retry logic
            const operation = async () => {
                return await this.apiClient.processDocument(documentBuffer, mimeType);
            };

            const extractedText = await GeminiErrorHandler.retryWithBackoff(operation);
            
            // Update success stats
            this.stats.successfulRequests++;
            
            // Return in Tesseract-compatible format
            return {
                data: {
                    text: extractedText || ''
                }
            };

        } catch (error) {
            this.stats.failedRequests++;
            GeminiErrorHandler.logError(error, 'Text extraction');
            throw error;
        } finally {
            // Update performance stats
            const processingTime = Date.now() - startTime;
            this.updateAverageProcessingTime(processingTime);
            
            // Clean up
            this.stats.concurrentRequests--;
            this.activeRequests.delete(requestId);
            
            // Process queue if available
            this.processQueue();
            
            console.log(`📊 OCR Request ${requestId} completed in ${processingTime}ms`);
        }
    }

    /**
     * Wait for an available slot when at concurrency limit
     */
    async waitForSlot() {
        return new Promise((resolve) => {
            this.requestQueue.push(resolve);
        });
    }

    /**
     * Process queued requests when slots become available
     */
    processQueue() {
        if (this.requestQueue.length > 0 && this.activeRequests.size < this.maxConcurrentRequests) {
            const nextRequest = this.requestQueue.shift();
            nextRequest();
        }
    }

    /**
     * Update average processing time
     * @param {number} processingTime - Time taken for this request
     */
    updateAverageProcessingTime(processingTime) {
        const totalProcessed = this.stats.successfulRequests + this.stats.failedRequests;
        this.stats.averageProcessingTime = 
            ((this.stats.averageProcessingTime * (totalProcessed - 1)) + processingTime) / totalProcessed;
    }

    /**
     * Validate document buffer
     * @param {Buffer} buffer - Document buffer to validate
     */
    validateDocumentBuffer(buffer) {
        if (!buffer || !Buffer.isBuffer(buffer)) {
            throw new Error('Invalid document buffer provided');
        }
        
        if (buffer.length === 0) {
            throw new Error('Document buffer is empty');
        }
    }

    /**
     * Detect MIME type from buffer and filename
     * @param {Buffer} buffer - Document buffer
     * @param {string} filename - Original filename
     * @returns {string} - Detected MIME type
     */
    detectMimeType(buffer, filename = '') {
        // Check file signature (magic numbers)
        if (buffer.length >= 4) {
            const signature = buffer.subarray(0, 4);
            
            // JPEG signatures
            if (signature[0] === 0xFF && signature[1] === 0xD8) {
                return 'image/jpeg';
            }
            
            // PNG signature
            if (signature[0] === 0x89 && signature[1] === 0x50 && 
                signature[2] === 0x4E && signature[3] === 0x47) {
                return 'image/png';
            }
            
            // PDF signature
            if (signature.toString('ascii', 0, 4) === '%PDF') {
                return 'application/pdf';
            }
            
            // GIF signature
            if (signature.toString('ascii', 0, 3) === 'GIF') {
                return 'image/gif';
            }
        }

        // Fallback to filename extension
        if (filename) {
            const ext = filename.toLowerCase().split('.').pop();
            switch (ext) {
                case 'jpg':
                case 'jpeg':
                    return 'image/jpeg';
                case 'png':
                    return 'image/png';
                case 'gif':
                    return 'image/gif';
                case 'webp':
                    return 'image/webp';
                case 'pdf':
                    return 'application/pdf';
            }
        }

        // Default to JPEG if unable to detect
        return 'image/jpeg';
    }

    /**
     * Validate MIME type support
     * @param {string} mimeType - MIME type to validate
     */
    validateMimeType(mimeType) {
        if (!this.supportedMimeTypes.includes(mimeType)) {
            throw new Error(`Unsupported document format: ${mimeType}. Supported formats: ${this.supportedMimeTypes.join(', ')}`);
        }
    }

    /**
     * Validate file size
     * @param {Buffer} buffer - Document buffer
     */
    validateFileSize(buffer) {
        if (buffer.length > this.maxFileSize) {
            const sizeMB = (buffer.length / (1024 * 1024)).toFixed(2);
            const maxSizeMB = (this.maxFileSize / (1024 * 1024)).toFixed(0);
            throw new Error(`Document size (${sizeMB}MB) exceeds maximum allowed size of ${maxSizeMB}MB`);
        }
    }

    /**
     * Get service statistics
     * @returns {Object} - Service statistics
     */
    getStats() {
        return {
            ready: this.ready,
            supportedFormats: this.supportedMimeTypes,
            maxFileSize: this.maxFileSize,
            maxFileSizeMB: Math.round(this.maxFileSize / (1024 * 1024)),
            performance: {
                totalRequests: this.stats.totalRequests,
                successfulRequests: this.stats.successfulRequests,
                failedRequests: this.stats.failedRequests,
                successRate: this.stats.totalRequests > 0 ? 
                    Math.round((this.stats.successfulRequests / this.stats.totalRequests) * 100) : 0,
                averageProcessingTime: Math.round(this.stats.averageProcessingTime),
                concurrentRequests: this.stats.concurrentRequests,
                maxConcurrentRequests: this.stats.maxConcurrentRequests,
                queueLength: this.requestQueue.length
            }
        };
    }

    /**
     * Reset performance statistics
     */
    resetStats() {
        this.stats = {
            totalRequests: 0,
            successfulRequests: 0,
            failedRequests: 0,
            averageProcessingTime: 0,
            concurrentRequests: this.stats.concurrentRequests, // Keep current concurrent count
            maxConcurrentRequests: 0
        };
    }

    /**
     * Get performance metrics for monitoring
     * @returns {Object} - Performance metrics
     */
    getPerformanceMetrics() {
        return {
            timestamp: new Date().toISOString(),
            averageProcessingTime: Math.round(this.stats.averageProcessingTime),
            successRate: this.stats.totalRequests > 0 ? 
                Math.round((this.stats.successfulRequests / this.stats.totalRequests) * 100) : 0,
            throughput: this.stats.totalRequests,
            concurrency: {
                current: this.stats.concurrentRequests,
                max: this.stats.maxConcurrentRequests,
                limit: this.maxConcurrentRequests,
                queueLength: this.requestQueue.length
            }
        };
    }
}