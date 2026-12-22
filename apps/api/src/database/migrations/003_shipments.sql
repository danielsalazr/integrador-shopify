CREATE UNIQUE INDEX order_lines_with_order ON delivery_order_lines(order_id,id);
CREATE TABLE order_shipments (
  order_id uuid PRIMARY KEY REFERENCES delivery_orders(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','confirmed')),
  version integer NOT NULL DEFAULT 1 CHECK(version>0),
  carrier text,
  tracking_number text,
  notes text,
  draft_hash text NOT NULL,
  photo bytea,
  photo_hash text,
  photo_uploaded_at timestamptz,
  updated_by uuid NOT NULL REFERENCES auth_users(id),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  confirmed_at timestamptz,
  CHECK ((status='confirmed')=(confirmed_at IS NOT NULL)),
  CHECK ((photo IS NULL)=(photo_hash IS NULL)),
  CHECK (photo IS NULL OR octet_length(photo)<=5242880)
);
CREATE TABLE shipment_lines (
  order_id uuid NOT NULL REFERENCES order_shipments(order_id),
  order_line_id bigint NOT NULL,
  quantity integer NOT NULL CHECK(quantity BETWEEN 0 AND 100000),
  PRIMARY KEY(order_id,order_line_id),
  FOREIGN KEY(order_id,order_line_id) REFERENCES delivery_order_lines(order_id,id)
);
