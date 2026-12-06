-- Rattrapage : un prospect qui a déjà un devis accepté (ou une facture émise) devient client.
UPDATE "customers" c
SET "status" = 'client', "updated_at" = now()
WHERE c."status" <> 'client'
  AND (
    EXISTS (SELECT 1 FROM "quotes" q WHERE q."customer_id" = c."id" AND q."status" = 'accepte')
    OR EXISTS (SELECT 1 FROM "invoices" i WHERE i."customer_id" = c."id" AND i."status" IN ('emise', 'partielle', 'payee'))
  );
