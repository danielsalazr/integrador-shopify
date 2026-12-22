ALTER TABLE seller_purchase_jobs DROP CONSTRAINT seller_purchase_jobs_state_check;
ALTER TABLE seller_purchase_jobs ADD CONSTRAINT seller_purchase_jobs_state_check
CHECK(state IN ('preview','awaiting_source','queued','sending','submitted','uncertain','confirmed','rejected'));
