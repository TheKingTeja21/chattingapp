import webPush from 'web-push';
const keys = webPush.generateVAPIDKeys();
console.log('\nAdd these values to your server environment. Keep the private key secret.\n');
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('VAPID_SUBJECT=mailto:YOUR-ADMIN-EMAIL@example.com\n');
