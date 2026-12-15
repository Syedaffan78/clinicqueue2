import React from 'react';
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from '@react-pdf/renderer';

export interface InvoicePdfData {
  invoiceNo: string;
  createdAt: string;
  status: string;
  paymentMethod: string | null;
  subtotal: number;
  discount: number;
  total: number;
  items: Array<{ label: string; qty: number; rate: number }>;
  clinic: { name: string; phone: string; upiId: string };
  patient: { name: string; mrn: string; phone: string };
  qrDataUrl?: string;
}

const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontSize: 10,
    fontFamily: 'Helvetica',
    color: '#111111',
    backgroundColor: '#ffffff',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e5e5',
    paddingBottom: 16,
    marginBottom: 20,
  },
  clinicName: { fontSize: 18, fontWeight: 'bold', color: '#000000' },
  muted: { fontSize: 9, color: '#615d59', marginTop: 3 },
  badge: {
    fontSize: 9,
    fontWeight: 'bold',
    color: '#0075de',
    backgroundColor: '#e6f3fe',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    alignSelf: 'flex-end',
  },
  metaGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 8,
    textTransform: 'uppercase',
    color: '#757575',
    marginBottom: 4,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#f6f5f4',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 4,
    fontWeight: 'bold',
    fontSize: 9,
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f0efed',
  },
  colDesc: { flex: 4 },
  colQty: { flex: 1, textAlign: 'right' },
  colRate: { flex: 1.5, textAlign: 'right' },
  colAmt: { flex: 1.5, textAlign: 'right' },
  totalsBox: {
    marginTop: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  qrBox: {
    alignItems: 'center',
    padding: 10,
    borderWidth: 1,
    borderColor: '#e5e5e5',
    borderRadius: 6,
  },
  qrImg: { width: 76, height: 76 },
  summaryTable: { width: 200 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#111111',
    fontSize: 13,
    fontWeight: 'bold',
  },
  footer: {
    position: 'absolute',
    bottom: 30,
    left: 40,
    right: 40,
    textAlign: 'center',
    fontSize: 8,
    color: '#757575',
  },
});

export function InvoicePdfDocument({ data }: { data: InvoicePdfData }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.clinicName}>{data.clinic.name}</Text>
            {data.clinic.phone ? <Text style={styles.muted}>Phone: {data.clinic.phone}</Text> : null}
            {data.clinic.upiId ? <Text style={styles.muted}>UPI: {data.clinic.upiId}</Text> : null}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontSize: 14, fontWeight: 'bold' }}>INVOICE {data.invoiceNo}</Text>
            <Text style={styles.muted}>Date: {data.createdAt.slice(0, 10)}</Text>
            <View style={{ marginTop: 6 }}>
              <Text style={styles.badge}>
                {data.status}
                {data.paymentMethod ? ` · ${data.paymentMethod}` : ''}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.metaGrid}>
          <View>
            <Text style={styles.sectionLabel}>Billed To</Text>
            <Text style={{ fontSize: 12, fontWeight: 'bold' }}>{data.patient.name}</Text>
            <Text style={styles.muted}>MRN: {data.patient.mrn}</Text>
            <Text style={styles.muted}>Phone: {data.patient.phone}</Text>
          </View>
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.colDesc}>Description</Text>
          <Text style={styles.colQty}>Qty</Text>
          <Text style={styles.colRate}>Rate (INR)</Text>
          <Text style={styles.colAmt}>Amount (INR)</Text>
        </View>

        {data.items.map((item, idx) => (
          <View key={idx} style={styles.tableRow}>
            <Text style={styles.colDesc}>{item.label}</Text>
            <Text style={styles.colQty}>{item.qty}</Text>
            <Text style={styles.colRate}>{item.rate.toFixed(2)}</Text>
            <Text style={styles.colAmt}>{(item.qty * item.rate).toFixed(2)}</Text>
          </View>
        ))}

        <View style={styles.totalsBox}>
          {data.qrDataUrl ? (
            <View style={styles.qrBox}>
              <Image src={data.qrDataUrl} style={styles.qrImg} />
              <Text style={{ fontSize: 7, color: '#615d59', marginTop: 4 }}>Scan to Pay via UPI</Text>
            </View>
          ) : (
            <View />
          )}

          <View style={styles.summaryTable}>
            <View style={styles.summaryRow}>
              <Text style={{ color: '#615d59' }}>Subtotal</Text>
              <Text>INR {data.subtotal.toFixed(2)}</Text>
            </View>
            {data.discount > 0 && (
              <View style={styles.summaryRow}>
                <Text style={{ color: '#615d59' }}>Discount</Text>
                <Text>- INR {data.discount.toFixed(2)}</Text>
              </View>
            )}
            <View style={styles.totalRow}>
              <Text>Total</Text>
              <Text>INR {data.total.toFixed(2)}</Text>
            </View>
          </View>
        </View>

        <Text style={styles.footer}>
          Generated by QueueFlow HMS · Computer-generated hospital invoice
        </Text>
      </Page>
    </Document>
  );
}

export async function renderInvoicePdfBuffer(data: InvoicePdfData): Promise<Buffer> {
  return renderToBuffer(<InvoicePdfDocument data={data} />);
}
