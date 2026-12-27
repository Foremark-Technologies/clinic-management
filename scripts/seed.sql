-- Fictional fixtures only. Apply once after 001_clinic.sql in an empty demo database.
INSERT INTO clinic_profile(id,name,category,reg_no,address,phone,whatsapp,timings_json)
VALUES(1,'Demo Clinic & Diagnostics','Outpatient clinic','DEMO-0001','1 Sample Road, Nagpur, Maharashtra','0000000000','0000000000',
'{"weekdays":"Mon – Sat, 9 am – 6 pm","weekend":"Sunday closed"}');
INSERT INTO doctors(name,qualification,council_reg_no,specialty,timings,photo_url,sort_order) VALUES
('Dr Mira Shah','MBBS, MD','DEMO-M01','General medicine','Mon – Sat, 9 am – 1 pm','/images/dr-priya-patel.svg',1),
('Dr Aman Roy','MBBS, MD','DEMO-M02','Internal medicine','Mon – Fri, 2 – 6 pm','/images/dr-david-chen.svg',2);
INSERT INTO services(category,name_en,name_mr,name_hi,rate_inr) VALUES
('Consultation','General OPD','सामान्य तपासणी','सामान्य परामर्श',450),
('Consultation','Follow-up','पुनर्तपासणी','दोबारा परामर्श',200),
('Consultation','Specialist consultation','तज्ज्ञ सल्ला','विशेषज्ञ परामर्श',750),
('Diagnostics / Lab','Complete blood count (CBC)','संपूर्ण रक्तगणना','पूर्ण रक्त गणना',300),
('Diagnostics / Lab','Lipid profile','लिपिड प्रोफाइल','लिपिड प्रोफाइल',650),
('Diagnostics / Lab','HbA1c','एचबीए१सी','एचबीए१सी',500),
('Diagnostics / Lab','Thyroid profile','थायरॉईड तपासणी','थायरॉइड जांच',550),
('Diagnostics / Lab','Blood sugar (fasting / PP)','रक्तशर्करा (उपाशी / जेवणानंतर)','रक्त शर्करा (खाली पेट / भोजन के बाद)',120),
('Procedures','12-lead ECG','१२ लीड ईसीजी','१२ लीड ईसीजी',350),
('Procedures','Minor wound dressing','जखमेची मलमपट्टी','घाव की पट्टी',250),
('Procedures','Nebulisation','नेब्युलायझेशन','नेबुलाइजेशन',180),
('Procedures','IV fluid','शिरेतून द्रव','नस से तरल',400),
('Day-Care / Bed','Observation bed','निरीक्षण खाट','निगरानी बेड',900),
('Day-Care / Bed','Day-care general bed','दिवसाची सामान्य खाट','डे केयर सामान्य बेड',1500),
('Day-Care / Bed','Semi-private room','निमखाजगी खोली','अर्ध-निजी कमरा',2400);
UPDATE services SET notes_en='Within 7 days',notes_mr='७ दिवसांच्या आत',notes_hi='७ दिनों के भीतर' WHERE id=2;
UPDATE services SET notes_en='Up to 4 hours',notes_mr='४ तासांपर्यंत',notes_hi='४ घंटे तक' WHERE id=13;
INSERT INTO patients(name,phone,age,sex,address,allergies_notes) VALUES
('Anaya Joshi','0000000001',29,'Female','Sample Street 1',''),
('Kabir Rao','0000000002',46,'Male','Sample Street 2',''),
('Isha Kumar','0000000003',36,'Female','Sample Street 3',''),
('Neil Jain','0000000004',52,'Male','Sample Street 4',''),
('Diya Patil','0000000005',23,'Female','Sample Street 5',''),
('Arun Sen','0000000006',68,'Male','Sample Street 6','');
SELECT new_token(1,1,clinic_today(),'Completed');
SELECT new_token(2,1,clinic_today(),'In Consultation');
SELECT new_token(3,1,clinic_today(),'Waiting');
SELECT new_token(4,2,clinic_today(),'Booked');
SELECT issue_document('estimates',2,'[{"service_id":1,"qty":1},{"service_id":4,"qty":1}]',0,'',0,NULL);
SELECT issue_document('estimates',3,'[{"service_id":9,"qty":1}]',0,'',0,NULL);
SELECT issue_document('invoices',1,'[{"service_id":1,"qty":1},{"service_id":4,"qty":1}]',0,'',0,'UPI');
SELECT issue_document('invoices',5,'[{"service_id":3,"qty":1}]',0,'',0,'Card');
SELECT issue_document('invoices',6,'[{"service_id":6,"qty":1}]',0,'',0,'Cash');
SELECT issue_document('invoices',2,'[{"service_id":7,"qty":1},{"service_id":6,"qty":1}]',0,'',0,NULL);
INSERT INTO complaints(patient_name,phone,category,summary) VALUES('Anaya Joshi','0000000001','Records','Please provide a duplicate itemised bill.');
INSERT INTO complaints(patient_name,phone,category,summary,source,status,resolution_note,resolved_at)
VALUES('Arun Sen','0000000006','Delay','Waited past my time slot.','Walk-in','Resolved','Shared revised time.',now());
