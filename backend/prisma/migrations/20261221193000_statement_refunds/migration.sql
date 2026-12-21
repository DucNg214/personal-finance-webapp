BEGIN;
ALTER TABLE card_statements ADD COLUMN refund_applied DECIMAL(15,2) NOT NULL DEFAULT 0;

-- Rebuild derived allocations from the original ledger. Statement amounts,
-- closing/due dates, transfers, and wallet balances are preserved.
UPDATE card_statements SET paid = 0, refund_applied = 0;
DO $$
DECLARE
  event_row RECORD;
  statement_row RECORD;
  available NUMERIC;
  part NUMERIC;
BEGIN
  FOR event_row IN
    SELECT e.* FROM (
      SELECT to_wallet_id AS wallet_id, transfer_date AS happened_at,
             id, false AS refund, COALESCE(received_amount, amount) AS amount
      FROM transfers
      UNION ALL
      SELECT wallet_id, transaction_date, id, true, amount
      FROM transactions WHERE is_card_refund AND deleted_at IS NULL
    ) e
    WHERE EXISTS (SELECT 1 FROM card_statements s WHERE s.wallet_id = e.wallet_id)
    ORDER BY e.wallet_id, e.happened_at, e.refund, e.id
  LOOP
    available := event_row.amount;
    FOR statement_row IN
      SELECT * FROM card_statements
      WHERE wallet_id = event_row.wallet_id
        AND close_date < ((event_row.happened_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
      ORDER BY close_date, id
    LOOP
      EXIT WHEN available <= 0;
      part := LEAST(available, GREATEST(0, statement_row.amount - statement_row.paid - statement_row.refund_applied));
      IF part > 0 THEN
        UPDATE card_statements
        SET paid = paid + CASE WHEN event_row.refund THEN 0 ELSE part END,
            refund_applied = refund_applied + CASE WHEN event_row.refund THEN part ELSE 0 END
        WHERE id = statement_row.id;
        available := available - part;
      END IF;
    END LOOP;
  END LOOP;
END $$;
COMMIT;
