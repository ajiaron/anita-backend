import twilio from "twilio";
import dotenv from "dotenv";
dotenv.config({ path: '.env.local' });
import axios from "axios";


const client = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

async function telegramSendText(message) {
  const botToken = process.env.BOT_TOKEN;
  const chatId = process.env.BOT_CHAT_ID;

  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

  return axios.get(url, {
    params: {
      chat_id: chatId,
      parse_mode: "Markdown",
      text: message,
    },
  });
}
async function main() {
  try {
    //const msg = await client.messages.create({
    //  body: "Hello from Twilio + Node.js!",
    //  from: process.env.TWILIO_FROM_NUMBER,
     // to: "+14088988388",
   // });
    await telegramSendText("hey buddy")
    console.log("sent")

    //console.log("SMS sent:", msg.sid);
  } catch (err) {
    console.error(err);
  }
}

main();
