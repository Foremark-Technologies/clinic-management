-- Unconfigured profile only. No fictional patient, doctor, service, appointment or billing records.
-- Configure clinic information through staff settings before evaluating workflows.
INSERT INTO clinic_profile(id,name,category,reg_no,address,phone,whatsapp,timings_json)
VALUES (1,'Clinic setup required','','','','','','{"weekdays":"","weekend":""}'::jsonb);
