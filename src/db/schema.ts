import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp, numeric, boolean } from 'drizzle-orm/pg-core';

// Define the 'users' table aligned with Firebase Auth UID
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  fullName: text('full_name'),
  role: text('role').default('Super Admin'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Define the 'students' table
export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  studentId: text('student_id').notNull().unique(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  admissionNo: text('admission_no').notNull(),
  classGrade: text('class_grade').notNull(),
  section: text('section').notNull(),
  rollNo: text('roll_no'),
  parentPhone: text('parent_phone'),
  status: text('status').default('Active'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Define the 'fee_payments' table
export const feePayments = pgTable('fee_payments', {
  id: serial('id').primaryKey(),
  receiptNo: text('receipt_no').notNull().unique(),
  studentId: text('student_id').notNull(),
  paidAmount: numeric('paid_amount').notNull(),
  paymentMode: text('payment_mode').notNull(),
  date: text('date').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});
