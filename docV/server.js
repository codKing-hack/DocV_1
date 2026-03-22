import express from "express";
import mongoose from "mongoose";
import path from "path";
import session from "express-session";
import bcrypt from "bcrypt";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import Web3 from "web3";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import qrcode from 'qrcode';
import MongoStore from "connect-mongodb-session";
import pinataSDK from '@pinata/sdk';
import stream from 'stream';
import { GeminiOCRService } from './src/services/gemini/index.js';
import { GmailOTPService } from './src/services/gmail/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config({ path: path.join(__dirname, '.env') });

// Debug: Log environment variables loading
console.log('🔧 Environment variables loaded:');
console.log('- MONGODB_URI:', process.env.MONGODB_URI ? '✅ Set' : '❌ Missing');
console.log('- PINATA_API_KEY:', process.env.PINATA_API_KEY ? '✅ Set' : '❌ Missing');
console.log('- PINATA_SECRET_API_KEY:', process.env.PINATA_SECRET_API_KEY ? '✅ Set' : '❌ Missing');
console.log('- WEB3_PROVIDER_URL:', process.env.WEB3_PROVIDER_URL ? '✅ Set' : '❌ Missing');
console.log('- ACCOUNT_ADDRESS:', process.env.ACCOUNT_ADDRESS ? '✅ Set' : '❌ Missing');
console.log('- PRIVATE_KEY:', process.env.PRIVATE_KEY ? '✅ Set' : '❌ Missing');
console.log('- SESSION_SECRET:', process.env.SESSION_SECRET ? '✅ Set' : '❌ Missing');
console.log('- GEMINI_API_KEY:', process.env.GEMINI_API_KEY ? '✅ Set' : '❌ Missing');
console.log('- PORT:', process.env.PORT ? '✅ Set' : '❌ Missing');
console.log('📍 Current working directory:', process.cwd());
console.log('📁 .env file path:', path.join(__dirname, '.env'));
console.log('📊 Total env vars loaded:', Object.keys(process.env).length);
const app = express();
const port = process.env.PORT || 3000;

app.set('trust proxy', 1);

// CORS configuration for frontend-backend communication
app.use((req, res, next) => {
    // Allow requests from the same origin (since frontend is served by the same server)
    const allowedOrigins = [
        `http://localhost:${port}`,
        'http://localhost:3000',
        'http://localhost:3001',
        'http://localhost:5000'
    ];
    
    const origin = req.headers.origin;
    if (allowedOrigins.includes(origin)) {
        res.header('Access-Control-Allow-Origin', origin);
    }
    
    res.header('Access-Control-Allow-Credentials', 'true');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    
    // Handle preflight requests
    if (req.method === 'OPTIONS') {
        res.sendStatus(200);
    } else {
        next();
    }
});

app.use(express.json());

// --- CRITICAL FIX: Reading MONGODB_URI from environment ---
const MONGODB_URI = process.env.MONGODB_URI;
// --- Reading PINATA keys from environment ---
const PINATA_API_KEY = process.env.PINATA_API_KEY;
const PINATA_SECRET_API_KEY = process.env.PINATA_SECRET_API_KEY;
const SESSION_SECRET = process.env.SESSION_SECRET || "DEFAULT_SECRET_KEY";

// --- PINATA SETUP ---
const pinata = new pinataSDK(PINATA_API_KEY, PINATA_SECRET_API_KEY);
// -----------------------------------------------------------------


// --- SESSION STORE FIX: MongoDBStore ---
const MongoDBStore = MongoStore(session);
const sessionStore = new MongoDBStore({
    uri: MONGODB_URI,
    collection: 'sessions',
    expires: 1000 * 60 * 60 * 24 * 7,
});

sessionStore.on('error', function(error) {
    console.error("Session Store Error:", error);
});

app.use(
    session({
        secret: SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        store: sessionStore,
        cookie: {
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 1000 * 60 * 60 * 24 * 7
        },
    })
);

const storage = multer.memoryStorage();
const upload = multer({ storage });

// Serve vanilla frontend from frontend folder
app.use(express.static(path.join(__dirname, 'frontend')));

mongoose
    .connect(MONGODB_URI)
    .then(() => console.log(" Successfully connected to MongoDB Atlas!"))
    .catch((err) => console.error(" MongoDB Connection error:", err.message));

// --- Blockchain Setup (omitted for brevity) ---
const web3 = new Web3(process.env.WEB3_PROVIDER_URL || "http://127.0.0.1:7545");
const accountAddress = process.env.ACCOUNT_ADDRESS;
const privateKey = process.env.PRIVATE_KEY;

async function sendHashToBlockchain(fileHash) {
    try {
        if (!web3.utils.isAddress(accountAddress)) {
            throw new Error(`Invalid account address: ${accountAddress}. Please check your .env file.`);
        }
        if (!privateKey || privateKey.length < 64) {
            throw new Error("Private key is missing or invalid. Please check your .env file.");
        }

        const txCount = await web3.eth.getTransactionCount(accountAddress);
        const networkGasPrice = await web3.eth.getGasPrice();

        const increasedGasPrice = BigInt(networkGasPrice) * BigInt(125) / BigInt(100);

        const tx = {
            nonce: web3.utils.toHex(txCount),
            gasLimit: web3.utils.toHex(500000),
            gasPrice: web3.utils.toHex(increasedGasPrice),
            to: accountAddress,
            value: "0x0",
            data: web3.utils.toHex(fileHash),
        };

        const signedTx = await web3.eth.accounts.signTransaction(tx, privateKey);
        if (!signedTx || !signedTx.rawTransaction) {
            throw new Error("Failed to sign transaction, rawTransaction is missing.");
        }

        const receipt = await web3.eth.sendSignedTransaction(signedTx.rawTransaction);
        console.log(" Blockchain Tx Successful:", receipt.transactionHash);
        return receipt.transactionHash;
    } catch (err) {
        console.error(" Blockchain Tx Failed:", err.message || err);
        return null;
    }
}
// --- Gemini OCR Service Initialization ---
let geminiOCRService;
let ocrServiceReady = false;

(async () => {
    try {
        const geminiApiKey = process.env.GEMINI_API_KEY;
        if (!geminiApiKey) {
            throw new Error('GEMINI_API_KEY environment variable is required');
        }

        geminiOCRService = new GeminiOCRService(geminiApiKey);
        await geminiOCRService.initialize();
        ocrServiceReady = true;
        console.log("✅ Gemini OCR Service initialized successfully.");
    } catch (err) {
        console.error("❌ Error initializing Gemini OCR Service:", err.message || err);
        ocrServiceReady = false;
    }
})();

// --- Gmail OTP Service Initialization ---
let gmailOTPService;
let otpServiceReady = false;

(async () => {
    try {
        gmailOTPService = new GmailOTPService();
        await gmailOTPService.initialize();
        otpServiceReady = true;
        console.log("✅ Gmail OTP Service initialized successfully.");
    } catch (err) {
        console.error("❌ Error initializing Gmail OTP Service:", err.message || err);
        console.log("ℹ️  Gmail OTP Service will be available after OAuth2 setup");
        otpServiceReady = false;
    }
})();

// Helper function to ensure OCR service is ready
async function ensureOCRServiceReady() {
    if (!geminiOCRService || !ocrServiceReady) {
        throw new Error('OCR service is not ready. Please try again in a moment.');
    }
    return geminiOCRService;
}

// Helper function to ensure OTP service is ready
async function ensureOTPServiceReady() {
    if (!gmailOTPService || !otpServiceReady) {
        throw new Error('OTP service is not ready. Please complete Gmail OAuth2 setup first.');
    }
    return gmailOTPService;
}

// --- Mongoose Schemas ---
const userSchema = new mongoose.Schema({
    fullName: String,
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    phone: { type: String },
    walletAddress: { type: String, unique: true, sparse: true },
    emailVerified: { type: Boolean, default: false },
    verifiedAt: { type: Date }
});
const User = mongoose.model("User", userSchema, "users");

const otpVerificationSchema = new mongoose.Schema({
    email: { type: String, required: true },
    otp: { type: String, required: true },
    type: { type: String, enum: ['signup', 'signin'], required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    verified: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now }
});
const OTPVerification = mongoose.model("OTPVerification", otpVerificationSchema, "otp_verifications");

const authorizedDocumentSchema = new mongoose.Schema({
    docNumber: { type: String, required: true, unique: true },
    docType: String,
});
const AuthorizedDocument = mongoose.model(
    "AuthorizedDocument",
    authorizedDocumentSchema,
    "authorized_documents"
);

const verificationSchema = new mongoose.Schema({
    qrId: { type: String, unique: true, sparse: true },
    docId: String,
    docType: String,
    docNumber: String,
    fileHash: String,
    transactionHash: String,
    verificationStatus: { type: String, default: "Pending" },
    userId: mongoose.Schema.Types.ObjectId,
    submittedAt: { type: Date, default: Date.now },
    documentCID: String, // <-- Stores the IPFS Content Identifier
});
const DocumentVerification = mongoose.model(
    "DocumentVerification",
    verificationSchema,
    "document_verifications"
);

const messageSchema = new mongoose.Schema({
    subject: String,
    message: String,
    submittedBy: mongoose.Schema.Types.ObjectId,
    submittedAt: { type: Date, default: Date.now },
});
const ContactMessage = mongoose.model(
    "ContactMessage",
    messageSchema,
    "contact_messages"
);

const settingsSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    emailNotifications: { type: Boolean, default: true },
    smsNotifications: { type: Boolean, default: false },
});
const UserSettings = mongoose.model("UserSettings", settingsSchema, "user_settings");

// --- Middleware (omitted for brevity) ---
function isAuthenticated(req, res, next) {
    if (req.session.userId) return next();
    res.status(401).json({ message: "Authentication required" });
}

// ----------------------------------------------------
// --- ROUTES (Defined after all Models & Middleware) ---
// ----------------------------------------------------

// Gmail OAuth2 Setup Routes
app.get("/api/gmail/auth", (req, res) => {
    try {
        if (!gmailOTPService) {
            return res.status(503).json({ message: "Gmail service not initialized" });
        }
        
        const authUrl = gmailOTPService.getAuthUrl();
        res.json({ authUrl });
    } catch (error) {
        console.error("Error getting Gmail auth URL:", error.message);
        res.status(500).json({ message: "Failed to get authorization URL" });
    }
});

app.post("/api/gmail/callback", async (req, res) => {
    try {
        const { code } = req.body;
        if (!code) {
            return res.status(400).json({ message: "Authorization code is required" });
        }

        await gmailOTPService.setCredentials(code);
        otpServiceReady = true;
        
        res.json({ message: "Gmail authorization successful! OTP service is now ready." });
    } catch (error) {
        console.error("Error setting Gmail credentials:", error.message);
        res.status(500).json({ message: "Failed to authorize Gmail access" });
    }
});

// Step 1: Request OTP for signup
app.post("/api/auth/request-signup-otp", async (req, res) => {
    const { fullName, email: bodyEmail, password, phone, _resend } = req.body;
    
    try {
        // Support resend: use session data if _resend flag is set
        let signupEmail = bodyEmail;
        let signupFullName = fullName;
        let signupPassword = password;
        let signupPhone = phone;

        if (_resend && req.session.pendingSignup) {
            // Resend: pull from existing session
            signupEmail    = req.session.pendingSignup.email;
            signupFullName = req.session.pendingSignup.fullName;
            signupPassword = req.session.pendingSignup.password;
            signupPhone    = req.session.pendingSignup.phone;
        }

        // Check if user already exists
        const existingUser = await User.findOne({ email: signupEmail });
        if (existingUser) {
            return res.status(400).json({ message: "Email already registered" });
        }

        // Validate required fields
        if (!signupFullName || !signupEmail || !signupPassword) {
            return res.status(400).json({ message: "Full name, email, and password are required" });
        }

        // Check if OTP service is ready
        try {
            await ensureOTPServiceReady();
        } catch (error) {
            return res.status(503).json({ 
                message: "OTP service not available. Please check GMAIL_EMAIL and GMAIL_APP_PASSWORD in .env.",
                needsGmailAuth: true
            });
        }

        // Store signup data temporarily in session
        req.session.pendingSignup = {
            fullName: signupFullName,
            email: signupEmail,
            password: signupPassword,
            phone: signupPhone,
            timestamp: Date.now()
        };

        // Send OTP
        await gmailOTPService.sendOTP(signupEmail, 'signup');
        
        res.json({ 
            message: "Verification code sent to your email. Please check your inbox.",
            email: signupEmail
        });
    } catch (error) {
        console.error("Error requesting signup OTP:", error.message);
        res.status(500).json({ message: "Failed to send verification code: " + error.message });
    }
});


// Step 2: Verify OTP and complete signup
app.post("/api/auth/verify-signup-otp", async (req, res) => {
    const { email, otp } = req.body;
    
    try {
        if (!email || !otp) {
            return res.status(400).json({ message: "Email and OTP are required" });
        }

        // Check if we have pending signup data
        if (!req.session.pendingSignup || req.session.pendingSignup.email !== email) {
            return res.status(400).json({ message: "No pending signup found for this email" });
        }

        // Check if signup data is not too old (15 minutes)
        const signupAge = Date.now() - req.session.pendingSignup.timestamp;
        if (signupAge > 15 * 60 * 1000) {
            delete req.session.pendingSignup;
            return res.status(400).json({ message: "Signup session expired. Please start over." });
        }

        // Verify OTP
        const verification = gmailOTPService.verifyOTP(email, otp);
        if (!verification.success) {
            return res.status(400).json({ message: verification.message });
        }

        // Create user account
        const { fullName, password, phone } = req.session.pendingSignup;
        const hashedPassword = await bcrypt.hash(password, 10);
        
        const user = new User({ 
            fullName, 
            email, 
            password: hashedPassword, 
            phone,
            emailVerified: true,
            verifiedAt: new Date()
        });
        await user.save();

        // Create user settings
        await new UserSettings({ userId: user._id }).save();

        // Set session
        req.session.userId = user._id;
        delete req.session.pendingSignup;

        res.status(201).json({ 
            message: "Account created and verified successfully!",
            user: { fullName: user.fullName, email: user.email }
        });
    } catch (error) {
        console.error("Error verifying signup OTP:", error.message);
        res.status(500).json({ message: "Failed to verify account" });
    }
});

// Step 1: Request OTP for signin
app.post("/api/auth/request-signin-otp", async (req, res) => {
    const { email, password } = req.body;
    
    try {
        if (!email || !password) {
            return res.status(400).json({ message: "Email and password are required" });
        }

        // Check if user exists and password is correct
        const user = await User.findOne({ email });
        if (!user) {
            return res.status(400).json({ message: "Invalid credentials" });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: "Invalid credentials" });
        }

        // Check if OTP service is ready
        try {
            await ensureOTPServiceReady();
        } catch (error) {
            return res.status(503).json({ 
                message: "OTP service not available. Please contact administrator.",
                needsGmailAuth: true
            });
        }

        // Store signin data temporarily in session
        req.session.pendingSignin = {
            userId: user._id,
            email: user.email,
            timestamp: Date.now()
        };

        // Send OTP
        await gmailOTPService.sendOTP(email, 'signin');
        
        res.json({ 
            message: "Verification code sent to your email. Please check your inbox.",
            email: email
        });
    } catch (error) {
        console.error("Error requesting signin OTP:", error.message);
        res.status(500).json({ message: "Failed to send verification code" });
    }
});

// Step 2: Verify OTP and complete signin
app.post("/api/auth/verify-signin-otp", async (req, res) => {
    const { email, otp } = req.body;
    
    try {
        if (!email || !otp) {
            return res.status(400).json({ message: "Email and OTP are required" });
        }

        // Check if we have pending signin data
        if (!req.session.pendingSignin || req.session.pendingSignin.email !== email) {
            return res.status(400).json({ message: "No pending signin found for this email" });
        }

        // Check if signin data is not too old (15 minutes)
        const signinAge = Date.now() - req.session.pendingSignin.timestamp;
        if (signinAge > 15 * 60 * 1000) {
            delete req.session.pendingSignin;
            return res.status(400).json({ message: "Signin session expired. Please start over." });
        }

        // Verify OTP
        const verification = gmailOTPService.verifyOTP(email, otp);
        if (!verification.success) {
            return res.status(400).json({ message: verification.message });
        }

        // Get user data
        const user = await User.findById(req.session.pendingSignin.userId);
        if (!user) {
            return res.status(400).json({ message: "User not found" });
        }

        // Set session
        req.session.userId = user._id;
        delete req.session.pendingSignin;

        res.json({ 
            message: "Signed in successfully!", 
            user: { fullName: user.fullName, email: user.email }
        });
    } catch (error) {
        console.error("Error verifying signin OTP:", error.message);
        res.status(500).json({ message: "Failed to verify signin" });
    }
});

// Legacy routes (backward compatibility - will work if OTP service is not ready)
app.post("/api/auth/signup", async (req, res) => {
    const { fullName, email, password, phone } = req.body;
    
    // Check if OTP service is ready
    if (otpServiceReady && gmailOTPService && gmailOTPService.isReady()) {
        return res.status(400).json({ 
            message: "Please use the new OTP-based signup process",
            useOTP: true,
            redirectToOTP: true
        });
    }
    
    // Fallback to legacy signup if OTP service is not ready
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const user = new User({ 
            fullName, 
            email, 
            password: hashedPassword, 
            phone,
            emailVerified: false // Mark as not verified since no OTP was used
        });
        await user.save();

        req.session.userId = user._id;
        await new UserSettings({ userId: user._id }).save();

        res.status(201).json({ 
            message: "Account created successfully! (Email verification will be required once OTP service is set up)",
            user: { fullName: user.fullName, email: user.email }
        });
    } catch (error) {
        console.error("Error during legacy sign-up:", error.message);
        res.status(400).json({ message: "Email already in use or invalid data." });
    }
});

app.post("/api/auth/signin", async (req, res) => {
    const { email, password } = req.body;
    
    // Check if OTP service is ready
    if (otpServiceReady && gmailOTPService && gmailOTPService.isReady()) {
        return res.status(400).json({ 
            message: "Please use the new OTP-based signin process",
            useOTP: true,
            redirectToOTP: true
        });
    }
    
    // Fallback to legacy signin if OTP service is not ready
    try {
        const user = await User.findOne({ email });
        if (!user) return res.status(400).json({ message: "Invalid credentials." });

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return res.status(400).json({ message: "Invalid credentials." });

        req.session.userId = user._id;
        res.json({ 
            message: "Signed in successfully! (Email verification will be required once OTP service is set up)", 
            user: { fullName: user.fullName, email: user.email }
        });
    } catch (error) {
        console.error("Error during legacy sign-in:", error.message);
        res.status(500).json({ message: "Internal server error." });
    }
});

// OTP Service Status Route
app.get("/api/otp/status", (req, res) => {
    try {
        const status = gmailOTPService ? gmailOTPService.getStatus() : {
            initialized: false,
            hasCredentials: false,
            hasGmailAPI: false,
            ready: false
        };
        
        res.json({
            otpServiceReady,
            ...status,
            needsSetup: !otpServiceReady
        });
    } catch (error) {
        res.status(500).json({ message: "Failed to get OTP service status" });
    }
});

app.post("/api/auth/logout", (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error("Error destroying session:", err);
            return res.status(500).json({ message: "Failed to log out." });
        }
        res.json({ message: "Logged out successfully." });
    });
});

// User Profile Routes (omitted for brevity)
app.get("/api/profile", isAuthenticated, async (req, res) => {
    try {
        const user = await User.findById(req.session.userId).select("-password");
        if (!user) return res.status(404).json({ message: "User not found." });
        res.json(user);
    } catch (error) {
        console.error("Error fetching profile:", error.message);
        res.status(500).json({ message: "Failed to fetch profile." });
    }
});

app.put("/api/profile", isAuthenticated, async (req, res) => {
    try {
        const { fullName, email, phone } = req.body;

        const existingUser = await User.findOne({ email });
        if (existingUser && existingUser._id.toString() !== req.session.userId.toString()) {
            return res.status(400).json({ message: "Email already in use by another account." });
        }

        await User.findByIdAndUpdate(req.session.userId, { fullName, email, phone }, { new: true });
        res.json({ message: "Profile updated successfully!" });
    } catch (error) {
        console.error("Error updating profile:", error.message);
        res.status(500).json({ message: "Failed to update profile." });
    }
});

app.put("/api/settings", isAuthenticated, async (req, res) => {
    try {
        const { emailNotifications, smsNotifications } = req.body;
        await UserSettings.findOneAndUpdate({ userId: req.session.userId }, { emailNotifications, smsNotifications }, { new: true, upsert: true });
        res.json({ message: "Settings updated successfully!" });
    } catch (error) {
        console.error("Error updating settings:", error.message);
        res.status(500).json({ message: "Failed to update settings." });
    }
});

// --- RESTORED ROUTE: Link Wallet Address to Profile (FIXED LOCATION) ---
app.post("/api/profile/link-wallet", isAuthenticated, async (req, res) => {
    const { walletAddress } = req.body;
    const userId = req.session.userId;

    if (!walletAddress || !web3.utils.isAddress(walletAddress)) {
        return res.status(400).json({ message: "Invalid wallet address provided." });
    }

    try {
        const existingUser = await User.findOne({ walletAddress: web3.utils.toChecksumAddress(walletAddress) });
        if (existingUser && existingUser._id.toString() !== userId.toString()) {
            return res.status(400).json({ message: "This wallet address is already linked to another user account." });
        }

        await User.findByIdAndUpdate(userId, { walletAddress: web3.utils.toChecksumAddress(walletAddress) });
        res.json({ message: "Wallet address linked successfully!" });
    } catch (error) {
        console.error("Error linking wallet:", error.message);
        res.status(500).json({ message: "Failed to link wallet." });
    }
});

// Document Verification Route (omitted for brevity)
app.post("/api/verify", isAuthenticated, upload.single("document"), async (req, res) => {
    try {
        // Check if OCR service is ready
        await ensureOCRServiceReady();
    } catch (error) {
        return res.status(503).json({ message: error.message });
    }

    const { docType, docNumber } = req.body;
    const userId = new mongoose.Types.ObjectId(req.session.userId);

    if (!docType || !docNumber || !req.file) {
        return res.status(400).json({ message: "All fields are required (Document Type, Document Number, and Document File)." });
    }
    if (!req.file.buffer) {
        return res.status(400).json({ message: "Uploaded file is empty or corrupted." });
    }

    let documentCID = null;
    let verificationStatus = "Rejected";
    let transactionHash = null;
    let qrId;
    let qrCodeDataUrl = null;
    let qrLink = null;

    try {
        // =================================================================
        // *** FIX: STEP 1 - CHECK FOR EXISTING VERIFIED RECORD BY USER ***
        // =================================================================
        const existingRecord = await DocumentVerification.findOne({
            docNumber: docNumber,
            userId: userId, // Check by user ID as well
            verificationStatus: "Verified"
        });

        if (existingRecord) {
            console.log("Existing verified record found for this user. Regenerating QR Code Image.");

            const existingQrId = existingRecord.qrId;
            const existingQrLink = existingQrId ?
                `${process.env.RENDER_APP_URL || `http://localhost:${port}`}/verify-qr?id=${existingQrId}`
                : null;

            let existingQrCodeDataUrl = null;

            // --- CRITICAL FIX: Regenerate the QR Code Image Data URL ---
            if (existingQrLink) {
                existingQrCodeDataUrl = await qrcode.toDataURL(existingQrLink);
                console.log("QR Code Image Regenerated Successfully.");
            }
            // -----------------------------------------------------------

            return res.json({
                message: "Document Already Verified!",
                verificationStatus: "Verified",
                fileHash: existingRecord.fileHash,
                transactionHash: existingRecord.transactionHash,
                documentCID: existingRecord.documentCID,
                qrCodeLink: existingQrLink,       // Pass the permanent link
                qrCodeDataUrl: existingQrCodeDataUrl, // <-- PASS THE REGENERATED IMAGE DATA
            });
        }
        // =================================================================

        // --- STEP 2: PROCEED WITH NEW VERIFICATION (If no existing record found) ---

        // --- 2.1 OCR AND HASHING ---
        let text = '';
        try {
            const result = await geminiOCRService.extractText(req.file.buffer, req.file.originalname);
            text = result.data.text;
            console.log("OCR Extracted Text:", text);
        } catch (ocrError) {
            console.error("OCR Recognition Error:", ocrError.message);
            return res.status(500).json({ 
                message: "OCR processing failed. Please ensure the document is clear and readable.",
                error: ocrError.message 
            });
        }





        const fileHash = web3.utils.sha3(req.file.buffer);

        // --- 2.2 IPFS UPLOAD LOGIC ---
        if (pinata && PINATA_API_KEY && PINATA_SECRET_API_KEY) {
            const readableStreamForFile = stream.Readable.from(req.file.buffer);
            readableStreamForFile.path = req.file.originalname;

            const pinataResponse = await pinata.pinFileToIPFS(readableStreamForFile, {
                pinataMetadata: {
                    name: `Verified_Doc_${docNumber}`,
                    keyvalues: { docNumber: docNumber, userId: userId.toString() }
                }
            });

            documentCID = pinataResponse.IpfsHash;
            console.log("IPFS Upload Successful. CID:", documentCID);
        } else {
            console.error("Pinata SDK not fully initialized (check environment keys). Document CID will be null.");
        }

        // --- 2.3 AUTHORIZATION AND BLOCKCHAIN ---

        const docNumberFoundInText = text.includes(docNumber);



        if (docNumberFoundInText) {
            const isAuthorized = await AuthorizedDocument.findOne({ docNumber: docNumber });
            if (isAuthorized) {
                verificationStatus = "Verified";

                if (documentCID) {
                    transactionHash = await sendHashToBlockchain(fileHash);
                } else {
                    verificationStatus = "Rejected";
                    console.error("Verification failed: Document could not be pinned to IPFS.");
                }
            }
        }

        // --- 2.4 FINAL RECORD AND QR GENERATION ---
        if (verificationStatus === "Verified" && transactionHash && documentCID) {
            qrId = uuidv4(); // Generate new QR ID only for a new successful verification
            const baseUrl = process.env.RENDER_APP_URL || `http://localhost:${port}`;
            qrLink = `${baseUrl}/verify-qr?id=${qrId}`;
            qrCodeDataUrl = await qrcode.toDataURL(qrLink);
        } else {
            verificationStatus = "Rejected";
        }

        const verificationData = {
            docId: uuidv4(),
            docType,
            docNumber,
            fileHash,
            transactionHash,
            verificationStatus,
            userId,
            documentCID
        };

// ✅ ONLY add qrId if it exists
        if (qrId) {
            verificationData.qrId = qrId;
        }

        const newVerification = new DocumentVerification(verificationData);
        await newVerification.save();


        if (verificationStatus === "Verified") {
            res.json({
                message: "Document Found and Verified!",
                verificationStatus: "Verified",
                fileHash,
                transactionHash,
                qrCodeDataUrl,
                documentCID: documentCID,
                qrCodeLink: qrLink,
            });
        } else {
            res.status(404).json({
                message: "Document not found or invalid. Verification Rejected.",
                verificationStatus: "Rejected",
                fileHash: newVerification.fileHash, // Return hash even if rejected for debugging
                transactionHash: null,
                documentCID: null,
                qrCodeDataUrl: null,
                qrCodeLink: null
            });
        }

    } catch (error) {
        console.error("Error during verification:", error.message);
        if (error.message && error.message.includes('API Key') || error.message.includes('pinFileToIPFS')) {
            return res.status(500).json({ message: "Verification failed. Pinata API Keys may be incorrect or missing from your .env/Render environment." });
        }
        res.status(500).json({ message: `An internal server error occurred during verification: ${error.message}` });
    }
});


// QR Code Initial Check Endpoint (omitted for brevity)
app.get("/api/qr-check", async (req, res) => {
    const qrId = req.query.id;
    if (!qrId) {
        return res.status(400).json({ message: "QR Document ID is required." });
    }

    try {
        const verificationRecord = await DocumentVerification.findOne({ qrId: qrId });

        if (!verificationRecord) {
            return res.status(404).json({ message: "Document verification record not found for this QR code." });
        }

        res.json({
            verificationStatus: verificationRecord.verificationStatus,
            docType: verificationRecord.docType,
            submittedAt: verificationRecord.submittedAt,
            message: "Initial verification check successful."
        });
    } catch (error) {
        console.error("Error during QR initial check:", error.message);
        res.status(500).json({ message: "An internal server error occurred during QR check." });
    }
});

// FINAL: Web3 Signature Verification Endpoint with Authorization Check
app.post("/api/qr-verify-signature", async (req, res) => {
    const { qrId, walletAddress, signature, message } = req.body;

    if (!qrId || !walletAddress || !signature || !message) {
        return res.status(400).json({ message: "QR ID, Wallet Address, Signature, and Message are required." });
    }

    try {
        const recoveredAddress = await web3.eth.accounts.recover(message, signature);
        const recoveredAddressChecksum = web3.utils.toChecksumAddress(recoveredAddress);
        const walletAddressChecksum = web3.utils.toChecksumAddress(walletAddress);

        if (recoveredAddressChecksum !== walletAddressChecksum) {
            return res.status(401).json({ message: "Invalid cryptographic signature." });
        }

        const verificationRecord = await DocumentVerification.findOne({ qrId: qrId });
        if (!verificationRecord) {
            return res.status(404).json({ message: "Document record not found." });
        }

        const owner = await User.findById(verificationRecord.userId);

        if (!owner) {
            return res.status(404).json({ message: "Document owner not found." });
        }

        // IMPROVED LOGIC: Allow access if user has no wallet linked OR if wallet matches
        if (!owner.walletAddress) {
            // If owner hasn't linked a wallet, allow any valid signature but warn
            console.log(`⚠️  Document owner has no wallet linked. Allowing access for wallet: ${recoveredAddressChecksum}`);
            
            return res.json({
                message: "Signature verified. Full details revealed. (Note: Document owner has not linked a wallet)",
                docType: verificationRecord.docType,
                docNumber: verificationRecord.docNumber,
                fileHash: verificationRecord.fileHash,
                transactionHash: verificationRecord.transactionHash,
                verificationStatus: verificationRecord.verificationStatus,
                documentCID: verificationRecord.documentCID,
                warning: "The document owner has not linked a MetaMask wallet to their account."
            });
        }

        const ownerWalletChecksum = web3.utils.toChecksumAddress(owner.walletAddress);

        if (recoveredAddressChecksum !== ownerWalletChecksum) {
            console.warn(`ACCESS DENIED: Wallet ${recoveredAddressChecksum} tried to unlock document owned by ${ownerWalletChecksum}`);
            return res.status(403).json({ 
                message: "Access Denied: The signing wallet does not match the registered document owner.",
                details: {
                    yourWallet: recoveredAddressChecksum,
                    requiredWallet: ownerWalletChecksum,
                    suggestion: "Please use the correct wallet or link your current wallet to your account in the Profile section."
                }
            });
        }

        // Perfect match - wallet is linked and matches
        console.log(`✅ Wallet verification successful: ${recoveredAddressChecksum} matches owner wallet`);
        
        res.json({
            message: "Signature verified. Full details revealed.",
            docType: verificationRecord.docType,
            docNumber: verificationRecord.docNumber,
            fileHash: verificationRecord.fileHash,
            transactionHash: verificationRecord.transactionHash,
            verificationStatus: verificationRecord.verificationStatus,
            documentCID: verificationRecord.documentCID,
        });

    } catch (error) {
        console.error("Error during signature verification:", error.message || error);
        res.status(500).json({ message: "An internal server error occurred during signature verification." });
    }
});

// Test endpoint to add authorized documents (for development)
app.post("/api/add-test-documents", async (req, res) => {
    try {
        const testDocuments = [
            { docNumber: "BC-2023-001", docType: "Birth Certificate" },
            { docNumber: "BC-2023-002", docType: "Birth Certificate" },
            { docNumber: "EC-2023-001", docType: "Educational Certificate" },
            { docNumber: "EC-2023-002", docType: "Educational Certificate" },
            { docNumber: "PD-2023-001", docType: "Property Document" },
            { docNumber: "PD-2023-002", docType: "Property Document" },
            { docNumber: "ID-2023-001", docType: "Identity Document" },
            { docNumber: "ID-2023-002", docType: "Identity Document" },
            { docNumber: "TEST-001", docType: "Birth Certificate" },
            { docNumber: "TEST-002", docType: "Educational Certificate" }
        ];

        for (const doc of testDocuments) {
            await AuthorizedDocument.findOneAndUpdate(
                { docNumber: doc.docNumber },
                doc,
                { upsert: true, new: true }
            );
        }

        res.json({ 
            message: "Test authorized documents added successfully!", 
            count: testDocuments.length,
            documents: testDocuments
        });
    } catch (error) {
        console.error("Error adding test documents:", error.message);
        res.status(500).json({ message: "Failed to add test documents." });
    }
});

// Statistics and Contact Routes (omitted for brevity)
app.get("/api/stats", isAuthenticated, async (req, res) => {
    try {
        const userId = new mongoose.Types.ObjectId(req.session.userId);
        console.log("📊 Fetching statistics for user ID:", userId);

        // Get comprehensive document statistics
        const totalDocuments = await DocumentVerification.countDocuments({ userId });
        const verifiedDocuments = await DocumentVerification.countDocuments({
            userId,
            verificationStatus: "Verified",
        });
        const rejectedDocuments = await DocumentVerification.countDocuments({
            userId,
            verificationStatus: "Rejected",
        });
        const pendingDocuments = await DocumentVerification.countDocuments({
            userId,
            verificationStatus: "Pending",
        });

        // Get documents by type
        const documentsByType = await DocumentVerification.aggregate([
            { $match: { userId: userId } },
            { $group: { _id: "$docType", count: { $sum: 1 } } }
        ]);

        // Get recent activity (last 30 days)
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        
        const recentActivity = await DocumentVerification.countDocuments({
            userId,
            submittedAt: { $gte: thirtyDaysAgo }
        });

        // Calculate success rate
        const successRate = totalDocuments > 0 ? Math.round((verifiedDocuments / totalDocuments) * 100) : 0;

        const statistics = {
            // Dashboard compatibility (old field names)
            totalVerified: totalDocuments,
            successfulVerifications: verifiedDocuments,
            pendingRequests: pendingDocuments,
            
            // New comprehensive statistics
            totalDocuments,
            verifiedDocuments,
            rejectedDocuments,
            pendingDocuments,
            documentsByType: documentsByType.reduce((acc, item) => {
                acc[item._id] = item.count;
                return acc;
            }, {}),
            recentActivity,
            successRate,
            
            // Additional metrics
            totalIPFSUploads: await DocumentVerification.countDocuments({ 
                userId, 
                documentCID: { $exists: true, $ne: null } 
            }),
            totalBlockchainTransactions: await DocumentVerification.countDocuments({ 
                userId, 
                transactionHash: { $exists: true, $ne: null } 
            }),
        };

        console.log("📊 Statistics calculated:", statistics);
        res.json(statistics);
    } catch (error) {
        console.error("Error fetching statistics:", error.message);
        res.status(500).json({ message: "Failed to fetch statistics." });
    }
});

// Get user's verified documents
app.get("/api/documents", isAuthenticated, async (req, res) => {
    try {
        const userId = new mongoose.Types.ObjectId(req.session.userId);
        console.log("📊 Fetching documents for user ID:", userId);

        const documents = await DocumentVerification.find({ userId })
            .sort({ submittedAt: -1 }) // Most recent first
            .select('docId docType docNumber fileHash transactionHash verificationStatus submittedAt documentCID qrId');

        console.log(`📊 Found ${documents.length} documents for user`);

        // Transform the documents to match frontend expectations
        const transformedDocuments = documents.map(doc => ({
            id: doc.docId,
            docId: doc.docId,
            name: `${doc.docType} - ${doc.docNumber}`,
            docNumber: doc.docNumber,
            docType: doc.docType,
            ipfsHash: doc.documentCID,
            documentCID: doc.documentCID,
            uploadDate: doc.submittedAt, // Keep as Date object
            submittedAt: doc.submittedAt, // Keep as Date object
            status: doc.verificationStatus,
            fileType: 'application/pdf', // Default file type
            fileHash: doc.fileHash,
            transactionHash: doc.transactionHash,
            qrId: doc.qrId,
        }));

        console.log("📊 Transformed documents:", transformedDocuments.length);
        res.json(transformedDocuments);
    } catch (error) {
        console.error("Error fetching documents:", error.message);
        res.status(500).json({ message: "Failed to fetch documents." });
    }
});

// OCR Service Performance Monitoring Endpoint
app.get("/api/ocr/stats", isAuthenticated, async (req, res) => {
    try {
        if (!geminiOCRService || !ocrServiceReady) {
            return res.status(503).json({ message: "OCR service not available" });
        }

        const stats = geminiOCRService.getStats();
        const performanceMetrics = geminiOCRService.getPerformanceMetrics();

        res.json({
            service: "Gemini OCR",
            status: "ready",
            stats: stats,
            performance: performanceMetrics,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error("Error fetching OCR stats:", error.message);
        res.status(500).json({ message: "Failed to fetch OCR statistics." });
    }
});

// Get document content from IPFS with MetaMask verification
app.post("/api/documents/:docId/view", isAuthenticated, async (req, res) => {
    try {
        const { docId } = req.params;
        const { walletAddress, signature } = req.body;
        
        console.log("🔍 Document view request for docId:", docId);
        console.log("🦊 Wallet address:", walletAddress);
        
        // Find the document
        const userId = new mongoose.Types.ObjectId(req.session.userId);
        const document = await DocumentVerification.findOne({ 
            docId: docId, 
            userId: userId 
        });
        
        if (!document) {
            return res.status(404).json({ message: "Document not found." });
        }
        
        // Verify MetaMask signature
        if (!walletAddress || !signature) {
            return res.status(400).json({ message: "MetaMask verification required." });
        }
        
        try {
            // Verify the signature
            const message = `Access document: ${docId}`;
            const recoveredAddress = web3.eth.accounts.recover(message, signature);
            
            if (recoveredAddress.toLowerCase() !== walletAddress.toLowerCase()) {
                return res.status(401).json({ message: "Invalid MetaMask signature." });
            }
            
            console.log("✅ MetaMask signature verified for document access");
        } catch (sigError) {
            console.error("❌ Signature verification failed:", sigError.message);
            return res.status(401).json({ message: "Invalid signature format." });
        }
        
        // Fetch document from IPFS
        if (!document.documentCID) {
            return res.status(404).json({ message: "Document not found in IPFS." });
        }
        
        try {
            console.log("📥 Fetching document from IPFS:", document.documentCID);
            
            // Fetch from Pinata IPFS gateway
            const ipfsUrl = `https://gateway.pinata.cloud/ipfs/${document.documentCID}`;
            const response = await fetch(ipfsUrl);
            
            if (!response.ok) {
                throw new Error(`IPFS fetch failed: ${response.status}`);
            }
            
            const contentType = response.headers.get('content-type') || 'application/octet-stream';
            const buffer = await response.arrayBuffer();
            
            console.log("✅ Document fetched from IPFS successfully");
            
            // Return document metadata and content
            res.json({
                success: true,
                document: {
                    id: document.docId,
                    name: `${document.docType} - ${document.docNumber}`,
                    docType: document.docType,
                    docNumber: document.docNumber,
                    contentType: contentType,
                    size: buffer.byteLength,
                    ipfsHash: document.documentCID,
                    transactionHash: document.transactionHash,
                    verificationStatus: document.verificationStatus,
                    submittedAt: document.submittedAt
                },
                content: Buffer.from(buffer).toString('base64'), // Base64 encoded content
                downloadUrl: ipfsUrl
            });
            
        } catch (ipfsError) {
            console.error("❌ IPFS fetch error:", ipfsError.message);
            res.status(500).json({ message: "Failed to fetch document from IPFS." });
        }
        
    } catch (error) {
        console.error("❌ Document view error:", error.message);
        res.status(500).json({ message: "Failed to access document." });
    }
});

app.post("/api/contact", isAuthenticated, async (req, res) => {
    const { subject, message } = req.body;
    try {
        const contactMessage = new ContactMessage({
            subject,
            message,
            submittedBy: req.session.userId,
        });
        await contactMessage.save();
        res.status(201).json({ message: "Message sent successfully!" });
    } catch (error) {
        console.error("Error sending contact message:", error.message);
        res.status(500).json({ message: "Failed to send message." });
    }
});

// Gmail Setup Admin Route (for development/setup)
app.get("/admin/gmail-setup", (req, res) => {
    res.sendFile(path.join(__dirname, 'frontend', 'index.html'));
});

// Catch-all handler: send back vanilla frontend's index.html file for client-side routing
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'frontend', 'index.html'));
});

// --- Server Start ---
app.listen(port, () => {
    console.log(` Server is running on http://localhost:${port}`);
});