-- Optional sale metadata on a crosstrade row. Both columns stay NULL for every
-- existing row: nothing is back-filled, so older trades simply render "--".
--
-- transaction_id  : payment reference (UPI / PayPal / Wise), 100 chars max.
-- sold_currencies : whole bot-currency units sold to the buyer. On create this
--                   mirrors the wallet deduction; it is editable on its own.

ALTER TABLE crosstrades ADD COLUMN transaction_id VARCHAR(100) DEFAULT NULL;

ALTER TABLE crosstrades ADD COLUMN sold_currencies INT DEFAULT NULL;
