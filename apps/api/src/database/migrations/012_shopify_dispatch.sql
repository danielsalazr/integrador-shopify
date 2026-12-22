CREATE TABLE shopify_dispatch_sources (
  order_id uuid PRIMARY KEY REFERENCES delivery_orders(id),
  review_id uuid NOT NULL REFERENCES shopify_candidate_reviews(id),
  candidate_ids text[] NOT NULL
);
