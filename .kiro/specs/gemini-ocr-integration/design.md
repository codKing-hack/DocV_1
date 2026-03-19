# Design Document: Gemini OCR Integration

## Overview

This design outlines the integration of Google's Gemini Flash API to replace the current Tesseract.js OCR functionality in the document verification system. The integration will maintain full compatibility with the existing document verification workflow while providing improved accuracy, performance, and reliability.

The solution involves replacing the Tesseract.js worker with a Gemini API client that processes document images and PDFs using Google's advanced multimodal AI capabilities. The integration will be seamless, requiring no changes to the existing API endpoints or client-side code.

## Architecture

### High-Level Architecture

```mermaid
graph TB
    A[Client Upload] --> B[Express Server]
    B --> C[Multer Middleware]
    C --> D[Verify Endpoint]
    D --> E[Gemini OCR Service]
    E --> F[Gemini Flash API]
    F --> G[Text Extraction]
    G --> H[Document Verification Logic]
    H --> I[Blockchain & IPFS]
    I --> J[Response to Client]
    
    subgraph "New Components"
        E
        K[API Client]
        L[Error Handler]
        M[Response Parser]
    end
    
    E --> K
    K --> F
    F --> M
    M --> L
```

### Component Replacement Strategy

The current Tesseract.js worker will be completely replaced by a new Gemini OCR Service that maintains the same interface:

**Current Flow:**
```
Document Buffer → Tesseract Worker → OCR Text → Verification Logic
```

**New Flow:**
```
Document Buffer → Gemini OCR Service → Gemini API → OCR Text → Verification Logic
```

## Components and Interfaces

### 1. Gemini OCR Service

**Purpose:** Main service class that replaces Tesseract.js functionality

**Interface:**
```javascript
class GeminiOCRService {
  constructor(apiKey)
  async initialize()
  async extractText(documentBuffer, mimeType)
  isReady()
}
```

**Responsibilities:**
- Initialize Gemini API client
- Process document buffers for text extraction
- Handle API responses and error conditions
- Maintain compatibility with existing verification logic

### 2. Gemini API Client

**Purpose:** Low-level client for communicating with Gemini Flash API

**Interface:**
```javascript
class GeminiAPIClient {
  constructor(apiKey)
  async generateContent(imageData, prompt, mimeType)
  async processDocument(buffer, mimeType)
  validateApiKey()
}
```

**Responsibilities:**
- Manage HTTP requests to Gemini API
- Handle authentication and API key management
- Convert document buffers to base64 format
- Parse API responses

### 3. Response Parser

**Purpose:** Parse and extract text from Gemini API responses

**Interface:**
```javascript
class ResponseParser {
  static extractText(geminiResponse)
  static validateResponse(response)
  static sanitizeText(text)
}
```

**Responsibilities:**
- Extract text content from Gemini API JSON responses
- Validate response structure
- Clean and format extracted text for verification logic

### 4. Error Handler

**Purpose:** Comprehensive error handling and fallback mechanisms

**Interface:**
```javascript
class GeminiErrorHandler {
  static handleAPIError(error)
  static createUserFriendlyMessage(error)
  static shouldRetry(error)
  static sanitizeErrorForLogging(error)
}
```

**Responsibilities:**
- Handle various API error conditions
- Implement retry logic with exponential backoff
- Provide user-friendly error messages
- Prevent API key leakage in logs

## Data Models

### API Request Structure

```javascript
// Gemini API Request Format
{
  model: "gemini-2.5-flash",
  contents: [
    {
      inlineData: {
        mimeType: "image/jpeg" | "image/png" | "application/pdf",
        data: "base64EncodedDocumentData"
      }
    },
    {
      text: "Extract all text from this document. Return only the text content without any formatting or additional commentary."
    }
  ]
}
```

### API Response Structure

```javascript
// Gemini API Response Format
{
  candidates: [
    {
      content: {
        parts: [
          {
            text: "Extracted text content from the document..."
          }
        ]
      },
      finishReason: "STOP",
      safetyRatings: [...]
    }
  ]
}
```

### Error Response Structure

```javascript
// Error Response Format (maintaining compatibility)
{
  message: "OCR processing failed. Please ensure the document is clear and readable.",
  error: "Sanitized error message",
  status: 500
}
```

### Configuration Model

```javascript
// Environment Configuration
{
  GEMINI_API_KEY: "AIzaSyCF1Ih9t_7fhLooi2pZ32MdRAcqNVa0NgA",
  GEMINI_MODEL: "gemini-2.5-flash", // Default model
  GEMINI_MAX_RETRIES: 3,
  GEMINI_TIMEOUT: 30000, // 30 seconds
  GEMINI_API_VERSION: "v1beta" // API version
}
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Based on the prework analysis, I identified several properties that can be consolidated to eliminate redundancy:

**Property Reflection:**
- Properties 1 and 5 both test API communication and response parsing - these can be combined into a comprehensive API integration property
- Properties 2 and 9 both test output format compatibility - these can be combined into a single backward compatibility property  
- Properties 3 and 8 both test security aspects - these can be combined into a comprehensive security property
- Properties 7 and 10 both test performance aspects - these can be combined into a single performance property

**Final Consolidated Properties:**

### Property 1: Complete API Integration
*For any* valid document buffer and supported MIME type, when the Gemini OCR Service processes the document, the API Client should successfully communicate with Gemini Flash API, parse the response correctly, and return extracted text in the format expected by existing verification logic
**Validates: Requirements 1.4, 1.5, 2.2, 7.1, 7.2, 7.3**

### Property 2: Backward Compatibility Preservation
*For any* existing document verification request, the new Gemini OCR Service should process it using the same input format and return extracted text in the same structure as the previous Tesseract.js implementation
**Validates: Requirements 2.1, 2.3, 2.4**

### Property 3: Comprehensive Security Protection
*For any* error condition, logging operation, or API interaction, the system should never expose the Gemini API key in plain text and should sanitize all error messages to prevent sensitive information leakage
**Validates: Requirements 3.3, 3.4**

### Property 4: Document Format Support
*For any* document format (JPEG, PNG, PDF), when uploaded to the verification endpoint, the Gemini OCR Service should either process it successfully or return appropriate format-specific error messages
**Validates: Requirements 6.1, 6.2, 6.3**

### Property 5: Retry Logic with Exponential Backoff
*For any* transient API error (network timeout, temporary service unavailability), the Error Handler should implement exponential backoff retry logic and eventually succeed or fail gracefully after maximum retries
**Validates: Requirements 4.4**

### Property 6: Performance and Concurrency Improvement
*For any* document or set of concurrent documents, the Gemini OCR Service should complete text extraction faster than Tesseract.js and handle parallel requests efficiently without resource exhaustion
**Validates: Requirements 5.1, 5.2, 5.4, 5.5**

### Property 7: API Client Configuration
*For any* system startup, the API Client should successfully load the API key from environment variables and establish proper connection to Gemini Flash API
**Validates: Requirements 3.1, 8.4**

### Property 8: Request Formation Compliance
*For any* API request, the API Client should use proper HTTP methods, headers, and data encoding as specified by Gemini Flash API documentation
**Validates: Requirements 7.1, 7.2**

### Property 9: Document Size and Quality Handling
*For any* document with size or quality issues, the OCR Service should validate constraints before processing and return appropriate error messages or attempt processing as applicable
**Validates: Requirements 6.4, 6.5**

### Property 10: System Integration Compatibility
*For any* server startup or runtime operation, the OCR Service should integrate seamlessly with existing Express.js server, MongoDB schemas, and data structures without requiring architectural changes
**Validates: Requirements 8.3, 8.5**

## Error Handling

### Error Categories and Responses

#### 1. Authentication Errors
- **Condition:** Invalid or missing API key
- **Response:** "OCR service configuration error. Please contact support."
- **Action:** Log sanitized error, return 500 status

#### 2. Rate Limiting Errors  
- **Condition:** API quota exceeded or rate limits hit
- **Response:** "OCR service temporarily unavailable. Please try again in a few minutes."
- **Action:** Implement exponential backoff, return 429 status

#### 3. Network Errors
- **Condition:** Connection timeouts, network unavailability
- **Response:** "OCR processing failed due to network issues. Please try again."
- **Action:** Retry with exponential backoff (max 3 attempts), return 500 status

#### 4. Document Format Errors
- **Condition:** Unsupported file format or corrupted files
- **Response:** "Document format not supported. Please upload JPEG, PNG, or PDF files."
- **Action:** Return 400 status with format guidance

#### 5. Document Size Errors
- **Condition:** File size exceeds API limits
- **Response:** "Document size too large. Please upload files smaller than 20MB."
- **Action:** Return 413 status

#### 6. API Response Errors
- **Condition:** Malformed or unexpected API responses
- **Response:** "OCR processing failed. Please ensure the document is clear and readable."
- **Action:** Log full error details, return 500 status

### Retry Strategy

```javascript
// Exponential Backoff Configuration
const RETRY_CONFIG = {
  maxRetries: 3,
  baseDelay: 1000, // 1 second
  maxDelay: 10000, // 10 seconds
  backoffFactor: 2,
  retryableErrors: ['NETWORK_ERROR', 'TIMEOUT', 'RATE_LIMIT', 'TEMPORARY_FAILURE']
};
```

### Error Logging Strategy

- **Sanitize API keys** from all log messages
- **Log full error details** for debugging (server-side only)
- **Return user-friendly messages** to clients
- **Track error patterns** for monitoring and alerting

## Testing Strategy

### Unit Testing Approach

**Focus Areas:**
- **API Client Integration:** Test HTTP request formation, authentication, and response parsing
- **Error Handler Logic:** Test various error conditions and retry mechanisms  
- **Response Parser:** Test text extraction from different API response formats
- **Configuration Management:** Test environment variable loading and validation

**Key Test Cases:**
- Valid API responses with different text content
- Various error conditions (network, auth, rate limiting)
- Document format validation and processing
- API key sanitization in error messages
- Retry logic with different error types

### Property-Based Testing Configuration

**Testing Library:** fast-check (already in devDependencies)
**Test Configuration:** Minimum 100 iterations per property test
**Test Environment:** Jest with jsdom environment

**Property Test Implementation:**
- Each correctness property will be implemented as a separate property-based test
- Tests will generate random document buffers, API responses, and error conditions
- Each test will be tagged with: **Feature: gemini-ocr-integration, Property {number}: {property_text}**

**Mock Strategy:**
- Mock Gemini API responses for consistent testing
- Generate random document buffers for processing tests
- Simulate various error conditions for error handling tests
- Test concurrent request scenarios with multiple mock requests

### Integration Testing

**Test Scenarios:**
- End-to-end document processing through the verify endpoint
- Integration with existing MongoDB and blockchain components
- IPFS upload workflow with new OCR service
- Session management and user authentication flow

**Test Data:**
- Sample documents with known text content for accuracy validation
- Various document formats (JPEG, PNG, PDF) for format support testing
- Large documents for performance and timeout testing
- Corrupted files for error handling validation

### Performance Testing

**Metrics to Track:**
- Text extraction latency compared to Tesseract.js
- Memory usage during document processing
- Concurrent request handling capacity
- API response time distribution

**Benchmarking:**
- Process identical documents with both Tesseract.js and Gemini API
- Measure and compare processing times
- Test with various document sizes and complexities
- Monitor resource utilization patterns