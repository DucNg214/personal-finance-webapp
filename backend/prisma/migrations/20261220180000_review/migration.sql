ALTER TABLE wallets ADD COLUMN review_required BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE wallets w SET review_required = TRUE FROM users u
WHERE u.id=w.user_id AND (u.currency <> 'VND' OR (w.type='CREDIT_CARD' AND w.credit_limit IS NULL));

INSERT INTO categories(name,type,icon,color,updated_at)
SELECT 'Lãi và phí thẻ','EXPENSE','receipt','#64748B',now()
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Lãi và phí thẻ' AND type='EXPENSE');
