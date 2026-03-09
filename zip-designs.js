const express = require('express');
const router = express.Router();
const archiver = require('archiver');
const axios = require('axios');
const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');
const os = require('os');


const getJobs = (req) => {
    if (!req.app.locals.jobs) req.app.locals.jobs = {};
    return req.app.locals.jobs;
};

router.post('/api/generate-designs-zip', async (req, res) => {
    const { files, jobId } = req.body;
    if (!files || files.length === 0) return res.status(400).json({ error: 'No files provided' });

    res.json({ message: 'Processing started', jobId });

    (async () => {
        const jobs = getJobs(req);  // ← uses app.locals
        try {
            jobs[jobId] = { status: 'processing', progress: 0, total: files.length };
            // ... rest of your existing code unchanged, just uses local `jobs` variable ...
        } catch (error) {
            jobs[jobId] = { status: 'error', message: error.message };
        }
    })();
});

router.get('/api/zip-status/:jobId', (req, res) => {
    const jobs = getJobs(req);  // ← same app.locals object
    const job = jobs[req.params.jobId];
    if (!job) return res.status(404).json({ status: 'not_found' });
    res.json(job);
});

module.exports = router;