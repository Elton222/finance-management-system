// transaction.routes.js
const express = require('express');
const txRouter = express.Router();
const txCtrl = require('../controllers/transaction.controller');
const { protect } = require('../middleware/auth.middleware');

txRouter.use(protect);
txRouter.get('/', txCtrl.getTransactions);
txRouter.get('/:id', txCtrl.getTransaction);

module.exports = txRouter;
