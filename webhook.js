import https from 'https';

const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'without_remorse_webhook_token';
const INSTAGRAM_ACCESS_TOKEN = process.env.INSTAGRAM_ACCESS_TOKEN;
const BUSINESS_ACCOUNT_ID = process.env.BUSINESS_ACCOUNT_ID;

const DM_MESSAGE = `Thank you for following Without Remorse.
The Front Desk has recorded your arrival. The Mini Bar is opening soon with mixed-protein treats and meal toppers for residents who believe ordinary dining is beneath them.
Join the Guest List here: https://withoutremorse.com.au/`;

function makeHttpRequest(url, method, data) {
  return new Promise((resolve, reject) => {
    const options = {
      method,
      headers: {
        'Content-Type': 'application/json',
      },
    };

    const req = https.request(url, options, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          resolve({ status: res.statusCode, body: parsed });
        } catch {
          resolve({ status: res.statusCode, body });
        }
      });
    });

    req.on('error', (err) => {
      reject(err);
    });

    if (data) {
      req.write(JSON.stringify(data));
    }

    req.end();
  });
}

async function sendInstagramDM(recipientId) {
  if (!INSTAGRAM_ACCESS_TOKEN || !BUSINESS_ACCOUNT_ID) {
    console.error('Missing INSTAGRAM_ACCESS_TOKEN or BUSINESS_ACCOUNT_ID');
    return false;
  }

  const url = `https://graph.instagram.com/v18.0/${BUSINESS_ACCOUNT_ID}/messages`;
  const payload = {
    recipient: {
      id: recipientId,
    },
    message: {
      text: DM_MESSAGE,
    },
    access_token: INSTAGRAM_ACCESS_TOKEN,
  };

  try {
    const response = await makeHttpRequest(url, 'POST', payload);
    console.log('DM sent:', response);
    return response.status === 200;
  } catch (err) {
    console.error('Error sending DM:', err);
    return false;
  }
}

async function handleFollowEvent(event) {
  if (event.field === 'messaging' && event.value) {
    const messaging = event.value;
    
    // Check if this is a follow event
    if (messaging.follower) {
      const followerId = messaging.follower;
      console.log('New follower detected:', followerId);
      
      // Send DM to new follower
      const sent = await sendInstagramDM(followerId);
      if (sent) {
        console.log('DM successfully sent to:', followerId);
      } else {
        console.log('Failed to send DM to:', followerId);
      }
    }
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    // Webhook verification challenge from Instagram
    const verifyToken = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (verifyToken === VERIFY_TOKEN && challenge) {
      console.log('Webhook verified');
      res.status(200).send(challenge);
      return;
    }

    console.log('Webhook verification failed');
    res.status(403).send('Forbidden');
    return;
  }

  if (req.method === 'POST') {
    const body = req.body;

    if (body.object === 'instagram') {
      // Process each entry
      if (body.entry && Array.isArray(body.entry)) {
        for (const entry of body.entry) {
          if (entry.changes && Array.isArray(entry.changes)) {
            for (const change of entry.changes) {
              await handleFollowEvent(change);
            }
          }
        }
      }

      // Always return 200 to acknowledge receipt
      res.status(200).json({ received: true });
      return;
    }

    res.status(400).json({ error: 'Invalid object type' });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}
