import twilio from "twilio";
import dotenv from "dotenv";
dotenv.config({ path: '.env.local' });


const client = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);


async function main() {
  try {
    const msg = await client.messages.create({
      body: "Hello from Twilio + Node.js!",
      from: process.env.TWILIO_FROM_NUMBER,
      to: "+14088988388",
    });

    console.log("SMS sent:", msg.sid);
  } catch (err) {
    console.error(err);
  }
}

main();
