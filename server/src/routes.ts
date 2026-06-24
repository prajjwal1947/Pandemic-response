import { Router, Request, Response } from 'express';
import { getDbClient } from './db';
import { encryptVitalsPayloadAsync } from './utils/crypto';

const router = Router();

// --- INVENTORY MANAGEMENT ---

// GET /hospital-status
// Returns the current inventory count.
router.get('/hospital-status', async (req: Request, res: Response) => {
    let client;
    try {
        client = await getDbClient();
        const result = await client.query('SELECT count FROM inventory WHERE item_name = $1', ['Pfizer-Batch-A']);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Inventory not found' });
        }
        res.json({ count: result.rows[0].count });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Internal Server Error' });
    } finally {
        if (client) client.release();
    }
});

// POST /reserve-dose
// Accepts a patientId. Checks if stock > 0. Decrements stock. Inserts a reservation.
router.post('/reserve-dose', async (req: Request, res: Response) => {
    const { patientId } = req.body;
    let client;

    try {
        client = await getDbClient();
        await client.query('BEGIN');

        // Lock the inventory row so concurrent reservations cannot overbook.
        const stockRes = await client.query(
            'SELECT count FROM inventory WHERE item_name = $1 FOR UPDATE',
            ['Pfizer-Batch-A']
        );
        if (stockRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Inventory not found' });
        }

        const currentStock = stockRes.rows[0].count;

        if (currentStock <= 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'No doses available' });
        }

        await client.query('UPDATE inventory SET count = count - 1 WHERE item_name = $1', ['Pfizer-Batch-A']);
        await client.query('INSERT INTO reservations (patient_id, status, timestamp) VALUES ($1, $2, NOW())', [patientId, 'CONFIRMED']);
        await client.query('COMMIT');

        res.json({ success: true, message: 'Dose reserved' });

    } catch (err) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch {
                // Ignore rollback failures and return the original error.
            }
        }
        console.error(err);
        res.status(500).json({ error: 'Internal Server Error' });
    } finally {
        if (client) client.release();
    }
});

// --- VITALS INGESTION ---

// POST /ingest-vitals
// Accepts a batch of patient vitals, encrypts them, and acknowledges receipt.
// introduce worker thread here

router.post('/ingest-vitals', async (req: Request, res: Response) => {
    const { vitals } = req.body;

    const encrypted = await encryptVitalsPayloadAsync(vitals);

    res.json({ success: true, message: 'Vitals ingested', checksum: encrypted.slice(0, 12) });
});

export default router;
