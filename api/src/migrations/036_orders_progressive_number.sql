CREATE OR REPLACE FUNCTION orders_set_progressive_number()
RETURNS trigger AS $$
BEGIN
  IF NEW.progressive_number IS NULL THEN
    NEW.progressive_number := nextval('orders_progressive_seq');
  END IF;

  IF NEW.order_number IS NULL OR btrim(NEW.order_number) = '' THEN
    NEW.order_number := NEW.progressive_number::text;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_orders_set_progressive_number ON orders;

CREATE TRIGGER trg_orders_set_progressive_number
BEFORE INSERT ON orders
FOR EACH ROW
EXECUTE FUNCTION orders_set_progressive_number();

UPDATE orders
SET order_number = progressive_number::text
WHERE order_number IS NULL OR btrim(order_number) = '';
