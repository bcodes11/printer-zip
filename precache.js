const express = require('express');
const router = express.Router();
const archiver = require('archiver');
const axios = require('axios');
const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');
const os = require('os');
const cron = require('node-cron');

// ============ In-Memory State (RAM only — rebuilds on restart, that's fine) ============
const precacheQueue = [];
const precacheProcessing = {};
const MAX_CONCURRENT = 2;
// Master ZIP state
let masterRebuildTimer = null;
let masterZipStatus = { status: 'idle', url: null, expiresAt: 0, count: 0 };
const MASTER_ZIP_NAME = 'master-zip/combined.zip';

const jobs = {};

let masterZipRebuildTimer = null;



function scheduleMasterRebuild() {
    if (masterRebuildTimer) clearTimeout(masterRebuildTimer);
    // Debounce: wait 20s after last order finishes before rebuilding
    masterRebuildTimer = setTimeout(() => {
        buildMasterZip().catch(err => console.error('Master ZIP rebuild error:', err.message));
    }, 20000);
    console.log('📦 Master ZIP rebuild scheduled in 20s...');
}

async function buildMasterZip() {
    console.log('🏗️ Building master ZIP...');
    masterZipStatus = { status: 'building', url: null, expiresAt: 0, count: 0 };

    try {
        const AdmZip = require('adm-zip');
        const bucket = admin.storage().bucket();

        // Get ALL valid precached orders from Firestore
        const snapshot = await getDb().collection('precache_status').get();
        const validOrders = [];
        snapshot.forEach(doc => {
            if (Date.now() < doc.data().expiresAt) {
                validOrders.push({ orderId: doc.id, ...doc.data() });
            }
        });

        if (validOrders.length === 0) {
            masterZipStatus = { status: 'idle', url: null, expiresAt: 0, count: 0 };
            return;
        }

        console.log(`🏗️ Master ZIP: merging ${validOrders.length} orders...`);

        const tmpFilePath = path.join(os.tmpdir(), `master_combined.zip`);
        const output = fs.createWriteStream(tmpFilePath);
        const archive = archiver('zip', { zlib: { level: 1 } });
        archive.pipe(output);

        // Download all order ZIPs in parallel batches
        const BATCH = 15;
        const downloadedZips = [];

        for (let i = 0; i < validOrders.length; i += BATCH) {
            const batch = validOrders.slice(i, i + BATCH);
            const results = await Promise.allSettled(batch.map(async ({ orderId, zipFileName }) => {
                const tmpPath = path.join(os.tmpdir(), `master_order_${orderId}.zip`);
                await bucket.file(zipFileName || `pre-zips/${orderId}.zip`).download({ destination: tmpPath });
                return { orderId, tmpPath };
            }));
            results.forEach(r => { if (r.status === 'fulfilled') downloadedZips.push(r.value); });
            console.log(`🏗️ Master ZIP: downloaded batch ${Math.ceil((i+1)/BATCH)}/${Math.ceil(validOrders.length/BATCH)}`);
        }

        // Merge all into one archive
        for (const { orderId, tmpPath } of downloadedZips) {
            try {
                const zip = new AdmZip(tmpPath);
                zip.getEntries().forEach(entry => {
                    if (!entry.isDirectory) {
                        const safeName = entry.entryName
                            .replace(/[^\x20-\x7E\/]/g, '_')
                            .replace(/[<>:"|?*]/g, '_')
                            .replace(/_{2,}/g, '_');
                        const data = entry.getData();
                        if (data && data.length > 0) archive.append(data, { name: safeName });
                    }
                });
                fs.unlinkSync(tmpPath);
            } catch (err) {
                console.warn(`Master ZIP skipped ${orderId}: ${err.message}`);
                try { fs.unlinkSync(tmpPath); } catch (e) {}
            }
        }

        archive.finalize();
        await new Promise((resolve, reject) => {
            output.on('finish', resolve);
            output.on('error', reject);
        });

// NEW — resumable upload with retry
const stats = fs.statSync(tmpFilePath);
console.log(`📦 Master ZIP size: ${(stats.size / 1024 / 1024).toFixed(2)}MB — uploading...`);

const uploadWithRetry = async (retries = 3) => {
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            await bucket.upload(tmpFilePath, {
                destination: MASTER_ZIP_NAME,
                metadata: { contentType: 'application/zip' },
                resumable: true,
                timeout: 600000 // 10 min
            });
            return;
        } catch (err) {
            console.warn(`Upload attempt ${attempt}/${retries} failed: ${err.message}`);
            if (attempt === retries) throw err;
            await new Promise(r => setTimeout(r, 5000 * attempt));
        }
    }
};
await uploadWithRetry();
        const expiryMs = 3 * 60 * 60 * 1000;
        const [url] = await bucket.file(MASTER_ZIP_NAME).getSignedUrl({
            action: 'read',
            expires: Date.now() + expiryMs
        });

        masterZipStatus = {
            status: 'ready',
            url,
            expiresAt: Date.now() + expiryMs - (5 * 60 * 1000),
            count: validOrders.length,
            builtAt: Date.now()
        };

        fs.unlinkSync(tmpFilePath);
        console.log(`✅ Master ZIP ready: ${validOrders.length} orders`);

    } catch (err) {
        console.error('❌ Master ZIP failed:', err.message);
        masterZipStatus = { status: 'error', message: err.message, url: null, count: 0 };
    }
}

function scheduleMasterZipRebuild() {
    // Wait 60 seconds after the last order finishes before rebuilding
    // This batches all rapid completions into one rebuild
    if (masterZipRebuildTimer) clearTimeout(masterZipRebuildTimer);
    masterZipRebuildTimer = setTimeout(() => {
        console.log('⏱️ Triggering scheduled master ZIP rebuild...');
        buildMasterZip().catch(err => console.error('Scheduled master ZIP failed:', err.message));
    }, 60 * 1000); // 60 second debounce
}

// ============ Firestore helpers ============
const getDb = () => admin.firestore();

const savePrecacheDone = async (orderId, url, zipFileName) => {
    const expiresAt = Date.now() + (2 * 60 * 60 * 1000) - (5 * 60 * 1000);
    await getDb().collection('precache_status').doc(orderId).set({
        url,
        zipFileName,
        expiresAt,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
};

const getPrecacheDoneMany = async (orderIds) => {
    const results = {};
    const BATCH = 30;
    const bucket = admin.storage().bucket();

    for (let i = 0; i < orderIds.length; i += BATCH) {
        const batch = orderIds.slice(i, i + BATCH);
        const docs = await Promise.all(
            batch.map(id => getDb().collection('precache_status').doc(id).get())
        );

        await Promise.all(docs.map(async (doc, idx) => {
            if (!doc.exists) return;

            const data = doc.data();
            const orderId = batch[idx];

            // URL still valid
            if (Date.now() < data.expiresAt) {
                results[orderId] = data;
                return;
            }

            // URL expired — check if ZIP file still exists in Firebase Storage
            try {
                const zipFileName = data.zipFileName || `pre-zips/${orderId}.zip`;
                const [exists] = await bucket.file(zipFileName).exists();

                if (exists) {
                    // Regenerate signed URL
                    const expiryMs = 2 * 60 * 60 * 1000;
                    const [newUrl] = await bucket.file(zipFileName).getSignedUrl({
                        action: 'read',
                        expires: Date.now() + expiryMs
                    });

                    const newExpiresAt = Date.now() + expiryMs - (5 * 60 * 1000);

                    // Update Firestore with fresh URL
                    await getDb().collection('precache_status').doc(orderId).update({
                        url: newUrl,
                        expiresAt: newExpiresAt
                    });

                    results[orderId] = { ...data, url: newUrl, expiresAt: newExpiresAt };
                    console.log(`🔄 Regenerated signed URL for ${orderId}`);
                } else {
                    // ZIP file deleted from storage — remove Firestore doc too
                    await getDb().collection('precache_status').doc(orderId).delete();
                    console.log(`🗑️ ZIP missing from storage for ${orderId}, removed from Firestore`);
                }
            } catch (err) {
                console.warn(`Could not regenerate URL for ${orderId}:`, err.message);
            }
        }));
    }

    return results;
};

// ============ POST /api/queue-precache ============
router.post('/api/queue-precache', async (req, res) => {
    try {
        const { orders } = req.body;
        if (!orders || orders.length === 0) return res.status(400).json({ error: 'No orders provided' });

        let queued = 0;
        const orderIds = orders.map(o => o.orderId).filter(Boolean);
        const alreadyCached = await getPrecacheDoneMany(orderIds);

        for (const order of orders) {
            const { orderId, files } = order;
            if (!orderId || !files || files.length === 0) continue;
            if (alreadyCached[orderId]) continue;
            if (precacheQueue.find(q => q.orderId === orderId)) continue;
            if (precacheProcessing[orderId]) continue;

            precacheQueue.push({ orderId, files });
            queued++;
        }

        console.log(`📥 Pre-cache queue: ${queued} new orders added (${orderIds.length - queued} already cached)`);

        if (masterZipStatus.status === 'idle' || masterZipStatus.status === 'expired') {
            scheduleMasterRebuild();
        }

        res.json({ queued, queueLength: precacheQueue.length });

    } catch (err) {
        console.error('Queue precache error:', err.message);
        if (!res.headersSent) res.status(500).json({ error: err.message });
    }
});

// ============ GET /api/check-precache ============
router.get('/api/check-precache', async (req, res) => {
    const { orderIds } = req.query;

    if (!orderIds) {
        return res.status(400).json({ error: 'orderIds required' });
    }

    const ids = orderIds.split(',').filter(Boolean);

    try {
        const cachedData = await getPrecacheDoneMany(ids);

        const ready = {};
        const missing = [];

        for (const orderId of ids) {
            if (cachedData[orderId]) {
                ready[orderId] = cachedData[orderId].url;
            } else {
                missing.push(orderId);
            }
        }

        res.json({ ready, missing });
    } catch (err) {
        console.error('Check precache error:', err.message);
        res.json({ ready: {}, missing: ids });
    }
});

// ============ GET /api/precache-stats ============
router.get('/api/precache-stats', async (req, res) => {
    try {
        const snapshot = await getDb().collection('precache_status').get();

        let doneCount = 0;
        snapshot.forEach(doc => {
            if (Date.now() < doc.data().expiresAt) doneCount++;
        });

        res.json({
            queueLength: precacheQueue.length,
            processing: Object.keys(precacheProcessing).length,
            done: doneCount,
            processingIds: Object.keys(precacheProcessing),
        });
    } catch (err) {
        res.json({
            queueLength: precacheQueue.length,
            processing: Object.keys(precacheProcessing).length,
            done: 0,
            processingIds: Object.keys(precacheProcessing),
        });
    }
});

// ============ POST /api/precache-now ============
router.post('/api/precache-now', (req, res) => {
    const count = precacheQueue.length;
    processQueue().catch(err => console.error('Manual trigger error:', err.message));
    res.json({
        message: 'Processing triggered',
        queueLength: count,
        processing: Object.keys(precacheProcessing).length,
    });
});

// ============ Worker ============
async function processQueue() {
    const currentlyProcessing = Object.keys(precacheProcessing).length;
    if (currentlyProcessing >= MAX_CONCURRENT) return;

    const slotsAvailable = MAX_CONCURRENT - currentlyProcessing;
    const jobsToStart = precacheQueue.splice(0, slotsAvailable);
    if (jobsToStart.length === 0) return;

    console.log(`⚙️ Starting ${jobsToStart.length} pre-cache job(s). Queue remaining: ${precacheQueue.length}`);

    jobsToStart.forEach(job => {
        precacheProcessing[job.orderId] = true;
        buildOrderZip(job).finally(() => {
            delete precacheProcessing[job.orderId];
        });
    });
}

async function buildOrderZip({ orderId, files }) {
    console.log(`🔨 Building pre-cache ZIP for order ${orderId} (${files.length} files)`);

    try {
        const tmpFilePath = path.join(os.tmpdir(), `precache_${orderId}.zip`);
        const output = fs.createWriteStream(tmpFilePath);
        const archive = archiver('zip', { zlib: { level: 1 } });

        archive.pipe(output);

        files.filter(f => f.isText).forEach(f => {
            archive.append(f.content, { name: f.path });
        });

        const imageFiles = files.filter(f => !f.isText && f.url);
        const BATCH_SIZE = 10;

        for (let i = 0; i < imageFiles.length; i += BATCH_SIZE) {
            const batch = imageFiles.slice(i, i + BATCH_SIZE);
            await Promise.allSettled(
                batch.map(async (file) => {
                    try {
                        const response = await axios.get(file.url, {
                            responseType: 'arraybuffer',
                            timeout: 20000
                        });
                        archive.append(Buffer.from(response.data), { name: file.path });
                    } catch (err) {
                        console.warn(`Pre-cache skipped ${file.path}: ${err.message}`);
                        archive.append(`Failed: ${file.url}`, {
                            name: file.path.replace(/\.[^.]+$/, '_FAILED.txt')
                        });
                    }
                })
            );
        }

        archive.finalize();

        await new Promise((resolve, reject) => {
            output.on('finish', resolve);
            output.on('error', reject);
        });

        const stats = fs.statSync(tmpFilePath);
        console.log(`✅ ZIP built: ${orderId} (${(stats.size / 1024 / 1024).toFixed(2)}MB)`);

        const bucket = admin.storage().bucket();
        const zipFileName = `pre-zips/${orderId}.zip`;

        await bucket.upload(tmpFilePath, {
            destination: zipFileName,
            metadata: { contentType: 'application/zip' },
            resumable: false
        });

        const expiryMs = 2 * 60 * 60 * 1000;
        const [downloadUrl] = await bucket.file(zipFileName).getSignedUrl({
            action: 'read',
            expires: Date.now() + expiryMs
        });

        // Save to Firestore — survives server restarts
        await savePrecacheDone(orderId, downloadUrl, zipFileName);

        fs.unlinkSync(tmpFilePath);
        scheduleMasterRebuild();
        console.log(`✅ Pre-cache complete + saved to Firestore: ${orderId}`);

    
    } catch (error) {
        console.error(`❌ Pre-cache failed for ${orderId}:`, error.message);
    }
}

// ============ Cleanup ============
async function cleanupOldZips() {
    console.log('🗑️ Running daily pre-zip cleanup...');
    try {
        const bucket = admin.storage().bucket();
        const [files] = await bucket.getFiles({ prefix: 'pre-zips/' });
        let deleted = 0;
        const cutoff = Date.now() - (48 * 60 * 60 * 1000);

        for (const file of files) {
            const created = new Date(file.metadata.timeCreated).getTime();
            if (created < cutoff) {
                await file.delete();
                deleted++;
            }
        }

        const snapshot = await getDb().collection('precache_status').get();
        const batch = getDb().batch();
        let expiredCount = 0;

        snapshot.forEach(doc => {
            if (Date.now() > doc.data().expiresAt) {
                batch.delete(doc.ref);
                expiredCount++;
            }
        });

        if (expiredCount > 0) await batch.commit();

        console.log(`🗑️ Deleted ${deleted} old ZIPs, ${expiredCount} expired Firestore docs`);
    } catch (err) {
        console.error('Cleanup error:', err.message);
    }
}

// ============ Cron Jobs ============
cron.schedule('*/30 * * * * *', () => {
    processQueue().catch(err => console.error('Queue processor error:', err.message));
});

cron.schedule('0 3 * * *', () => {
    cleanupOldZips().catch(err => console.error('Cleanup error:', err.message));
});

setTimeout(() => processQueue(), 5000);

router.get('/api/merge-status/:jobId', (req, res) => {
    const job = jobs[req.params.jobId];
    if (!job) return res.status(404).json({ status: 'not_found' });
    res.json(job);
});
// Merges multiple pre-cached order ZIPs into one combined ZIP
router.post('/api/merge-precached-zips', async (req, res) => {
    const { orderIds } = req.body;
    if (!orderIds || orderIds.length === 0) return res.status(400).json({ error: 'No orderIds provided' });

    const tmpFilePath = path.join(os.tmpdir(), `merge_${Date.now()}.zip`);

    try {
        const AdmZip = require('adm-zip');
        const cachedData = await getPrecacheDoneMany(orderIds);
        const bucket = admin.storage().bucket();

        // Download all order ZIPs in parallel batches
        const DOWNLOAD_BATCH = 15;
        const downloadedZips = [];

        for (let i = 0; i < orderIds.length; i += DOWNLOAD_BATCH) {
            const batch = orderIds.slice(i, i + DOWNLOAD_BATCH);
            const results = await Promise.allSettled(
                batch.map(async (orderId) => {
                    const cached = cachedData[orderId];
                    if (!cached) return null;
                    const zipFileName = cached.zipFileName || `pre-zips/${orderId}.zip`;
                    const tmpPath = path.join(os.tmpdir(), `merge_order_${orderId}_${Date.now()}.zip`);
                    await bucket.file(zipFileName).download({ destination: tmpPath });
                    return { orderId, tmpPath };
                })
            );
            results.forEach(r => { if (r.status === 'fulfilled' && r.value) downloadedZips.push(r.value); });
            console.log(`⬇️ Merge: downloaded batch ${Math.ceil((i+1)/DOWNLOAD_BATCH)}/${Math.ceil(orderIds.length/DOWNLOAD_BATCH)}`);
        }

        // Write merged ZIP to temp file
        await new Promise((resolve, reject) => {
            const output = fs.createWriteStream(tmpFilePath);
            const archive = archiver('zip', { zlib: { level: 1 } });

            output.on('close', resolve);
            output.on('error', reject);
            archive.on('error', reject);
            archive.pipe(output);

            for (const { orderId, tmpPath } of downloadedZips) {
                try {
                    const zip = new AdmZip(tmpPath);
                    zip.getEntries().forEach(entry => {
                        if (!entry.isDirectory) {
                            const safeName = entry.entryName
                                .replace(/[^\x20-\x7E\/]/g, '_')
                                .replace(/[<>:"|?*]/g, '_')
                                .replace(/_{2,}/g, '_');
                            const data = entry.getData();
                            if (data && data.length > 0) archive.append(data, { name: safeName });
                        }
                    });
                    fs.unlinkSync(tmpPath);
                } catch (err) {
                    console.warn(`Merge skipped ${orderId}: ${err.message}`);
                    try { fs.unlinkSync(tmpPath); } catch (e) {}
                }
            }

            archive.finalize();
        });

        const stats = fs.statSync(tmpFilePath);
        console.log(`✅ Merge complete: ${downloadedZips.length} orders, ${(stats.size / 1024 / 1024).toFixed(2)}MB`);

        // Send file to browser
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', 'attachment; filename="designs.zip"');
        res.setHeader('Content-Length', stats.size);

        const fileStream = fs.createReadStream(tmpFilePath);
        fileStream.pipe(res);
        fileStream.on('close', () => {
            try { fs.unlinkSync(tmpFilePath); } catch (e) {}
        });

    } catch (err) {
        console.error('Merge failed:', err.message);
        try { fs.unlinkSync(tmpFilePath); } catch (e) {}
        if (!res.headersSent) res.status(500).json({ error: err.message });
    }
});


router.delete('/api/precache/:orderId', async (req, res) => {
    const { orderId } = req.params;
    try {
        const bucket = admin.storage().bucket();
        // Delete from Firebase Storage
        try {
            await bucket.file(`pre-zips/${orderId}.zip`).delete();
        } catch (e) { /* file may not exist */ }
        // Delete from Firestore
        await getDb().collection('precache_status').doc(orderId).delete();
        // Reset master ZIP — it's now stale
        masterZipStatus = { status: 'idle', url: null, expiresAt: 0, count: 0 };
        scheduleMasterRebuild();
        res.json({ deleted: orderId });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});


// Get master ZIP status/URL
router.get('/api/master-zip-status', (req, res) => {
    // Check if URL has expired
    if (masterZipStatus.status === 'ready' && Date.now() > masterZipStatus.expiresAt) {
        masterZipStatus = { ...masterZipStatus, status: 'expired', url: null };
        // Trigger rebuild
        buildMasterZip().catch(err => console.error('Master ZIP refresh error:', err.message));
    }
    res.json(masterZipStatus);
});

// Manually trigger master ZIP rebuild
router.post('/api/build-master-zip', async (req, res) => {
    res.json({ message: 'Master ZIP build started' });
    buildMasterZip().catch(err => console.error('Master ZIP build failed:', err.message));
});

module.exports = router;