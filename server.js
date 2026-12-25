require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bodyParser = require('body-parser');
const cors = require('cors');
const TelegramBot = require('node-telegram-bot-api');

const app = express();
app.use(cors());
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true }));

// MongoDB Connect
mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log("✅ DB Connected"))
    .catch(err => console.error("❌ DB Error:", err));

// Schemas
const productSchema = new mongoose.Schema({
    name: String, price: Number, days: Number, 
    image: String, keys: [String], 
    createdAt: {type: Date, default: Date.now}
});
const Product = mongoose.model('Product', productSchema);

const txSchema = new mongoose.Schema({
    type: String, amount: Number, description: String, 
    status: String, key: String, user: String,
    date: {type: Date, default: Date.now}
});
const Transaction = mongoose.model('Transaction', txSchema);

// Telegram Bot
const bot = new TelegramBot(process.env.BOT_TOKEN, {polling: true});

// /store Command
bot.onText(/\/store/, async (msg) => {
    const chatId = msg.chat.id;
    try {
        const products = await Product.find({}).sort({createdAt: -1});
        let message = "🛍️ <b>Tanbir Store - Live Products</b>\n\n";
        
        if(products.length === 0) {
            message += "😔 Abhi koi product available nahi hai.";
        } else {
            products.forEach((p, i) => {
                const keysLeft = p.keys ? p.keys.length : 0;
                message += `<b>${i+1}. ${p.name}</b>\n`;
                message += `💰 Price: ₹${p.price}\n`;
                message += `⏳ Days: ${p.days}\n`;
                message += `🔑 Keys Left: ${keysLeft}\n\n`;
            });
        }
        
        bot.sendMessage(chatId, message, {parse_mode: 'HTML'});
    } catch(err) {
        bot.sendMessage(chatId, "❌ Error fetching products.");
    }
});

// API Routes
app.get('/api/products', async (req, res) => {
    try {
        const products = await Product.find({}).sort({createdAt: -1});
        res.json(products);
    } catch(err) {
        res.status(500).json({error: err.message});
    }
});

app.post('/api/add-product', async (req, res) => {
    try {
        const newProduct = new Product(req.body);
        await newProduct.save();
        
        // Notify Admin on Telegram
        bot.sendMessage(process.env.ADMIN_CHAT_ID, 
            `🆕 <b>NEW PRODUCT ADDED!</b>\n\n` +
            `📦 <b>Name:</b> ${req.body.name}\n` +
            `💰 <b>Price:</b> ₹${req.body.price}\n` +
            `⏳ <b>Days:</b> ${req.body.days}\n\n` +
            `✅ Live on Tanbir Store!`, 
            {parse_mode: 'HTML'}
        );
        
        res.json({success: true, product: newProduct});
    } catch(err) {
        res.status(500).json({error: err.message});
    }
});

app.post('/api/buy-product', async (req, res) => {
    try {
        const { productName, price, userName, key } = req.body;
        
        // Save transaction
        const tx = new Transaction({
            type: 'purchase', amount: price, 
            description: productName, status: 'success', 
            key: key, user: userName
        });
        await tx.save();
        
        // Remove used key from product
        await Product.updateOne(
            { name: productName }, 
            { $pull: { keys: key } }
        );
        
        // Notify Admin
        bot.sendMessage(process.env.ADMIN_CHAT_ID,
            `🛒 <b>NEW ORDER!</b>\n\n` +
            `👤 <b>User:</b> ${userName}\n` +
            `📦 <b>Product:</b> ${productName}\n` +
            `💰 <b>Price:</b> ₹${price}\n` +
            `🔑 <b>Key:</b> ${key}`,
            {parse_mode: 'HTML'}
        );
        
        res.json({success: true});
    } catch(err) {
        res.status(500).json({error: err.message});
    }
});

app.post('/api/recharge', async (req, res) => {
    try {
        const { userName, amount } = req.body;
        
        const tx = new Transaction({
            type: 'recharge', amount: amount,
            description: 'UPI Recharge', status: 'success',
            user: userName
        });
        await tx.save();
        
        bot.sendMessage(process.env.ADMIN_CHAT_ID,
            `💰 <b>NEW RECHARGE!</b>\n\n` +
            `👤 <b>User:</b> ${userName}\n` +
            `💸 <b>Amount:</b> ₹${amount}\n` +
            `✅ Status: Success`,
            {parse_mode: 'HTML'}
        );
        
        res.json({success: true});
    } catch(err) {
        res.status(500).json({error: err.message});
    }
});

app.get('/api/transactions/:user', async (req, res) => {
    try {
        const txs = await Transaction.find({user: req.params.user})
            .sort({date: -1});
        res.json(txs);
    } catch(err) {
        res.status(500).json({error: err.message});
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
});
