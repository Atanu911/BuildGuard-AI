import os
import json
from datetime import datetime, timezone
from typing import Dict, List, Optional
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm, cm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image
from reportlab.platypus import PageBreak
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
import csv
import io


class ReportService:
    """Professional inspection report generation."""

    @staticmethod
    def generate_pdf(project_data: Dict, deviations: List[Dict], analysis_data: Optional[Dict],
                     output_path: str) -> str:
        """Generate a professional PDF inspection report."""
        doc = SimpleDocTemplate(output_path, pagesize=A4,
                                topMargin=2 * cm, bottomMargin=2 * cm,
                                leftMargin=2 * cm, rightMargin=2 * cm)

        styles = getSampleStyleSheet()

        # Custom styles
        title_style = ParagraphStyle('CustomTitle', parent=styles['Title'],
                                     fontSize=24, spaceAfter=10,
                                     textColor=colors.HexColor('#1a1a2e'))
        heading_style = ParagraphStyle('CustomHeading', parent=styles['Heading2'],
                                       fontSize=14, spaceBefore=20, spaceAfter=10,
                                       textColor=colors.HexColor('#4169F5'))
        normal_style = ParagraphStyle('CustomNormal', parent=styles['Normal'],
                                      fontSize=10, spaceAfter=6)

        elements = []

        # Title
        elements.append(Paragraph("BuildGuard AI", title_style))
        elements.append(Paragraph("Construction Inspection Report", heading_style))
        elements.append(Spacer(1, 10))

        # Report metadata
        meta_data = [
            ["Report Generated:", datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")],
            ["Project:", project_data.get('name', 'N/A')],
            ["Location:", project_data.get('location', 'N/A')],
            ["Client:", project_data.get('client_name', 'N/A')],
            ["Building Type:", project_data.get('building_type', 'N/A')],
        ]

        meta_table = Table(meta_data, colWidths=[4 * cm, 12 * cm])
        meta_table.setStyle(TableStyle([
            ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, -1), 10),
            ('TEXTCOLOR', (0, 0), (0, -1), colors.HexColor('#555555')),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
        ]))
        elements.append(meta_table)
        elements.append(Spacer(1, 20))

        # Analysis Summary
        if analysis_data:
            elements.append(Paragraph("Analysis Summary", heading_style))
            summary_data = [
                ["Alignment Fitness:", f"{analysis_data.get('alignment_fitness', 0):.4f}"],
                ["Alignment RMSE:", f"{analysis_data.get('alignment_rmse', 0):.6f}"],
                ["Total Deviations:", str(analysis_data.get('total_deviations', 0))],
                ["Critical Issues:", str(analysis_data.get('critical_count', 0))],
                ["Warnings:", str(analysis_data.get('warning_count', 0))],
            ]
            summary_table = Table(summary_data, colWidths=[5 * cm, 11 * cm])
            summary_table.setStyle(TableStyle([
                ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
                ('FONTSIZE', (0, 0), (-1, -1), 10),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
            ]))
            elements.append(summary_table)
            elements.append(Spacer(1, 15))

        # Deviation Table
        if deviations:
            elements.append(Paragraph("Deviation Details", heading_style))

            table_header = ["#", "Component", "Type", "Status", "Deviation (mm)", "Review"]
            table_data = [table_header]

            from app.core.status_colors import get_status_meta

            for i, dev in enumerate(deviations[:50]):  # Limit to 50 for PDF
                meta = get_status_meta(dev.get('severity', 'missing'))
                table_data.append([
                    str(i + 1),
                    dev.get('component_id', 'N/A'),
                    dev.get('component_type', 'N/A'),
                    f"{meta['label']} ({meta['code']})",
                    f"{dev.get('deviation_magnitude', 0):.1f}",
                    dev.get('inspection_status', 'pending').title()
                ])

            dev_table = Table(table_data, colWidths=[1.2 * cm, 3.6 * cm, 2.5 * cm, 4.4 * cm, 2.8 * cm, 2.5 * cm])

            style_commands = [
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#0B1220')),
                ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
                ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
                ('FONTSIZE', (0, 0), (-1, -1), 8),
                ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
                ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#DDDDDD')),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
                ('TOPPADDING', (0, 0), (-1, -1), 6),
                ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#F8F9FA')]),
            ]

            # Color severity cells using centralized hex colors
            for i, dev in enumerate(deviations[:50]):
                meta = get_status_meta(dev.get('severity', 'missing'))
                style_commands.append(('TEXTCOLOR', (3, i + 1), (3, i + 1), colors.HexColor(meta['hex'])))
                style_commands.append(('FONTNAME', (3, i + 1), (3, i + 1), 'Helvetica-Bold'))

            dev_table.setStyle(TableStyle(style_commands))
            elements.append(dev_table)

        elements.append(Spacer(1, 30))

        # Disclaimer
        disclaimer_style = ParagraphStyle('Disclaimer', parent=styles['Normal'],
                                          fontSize=8, textColor=colors.HexColor('#999999'))
        elements.append(Paragraph(
            "DISCLAIMER: This report presents geometric comparison results between planned BIM models "
            "and actual construction scans. Deviation classifications are based on configurable tolerance "
            "thresholds and do not constitute structural safety assessments. Professional engineering "
            "review is required for any safety-related decisions.",
            disclaimer_style
        ))
        elements.append(Spacer(1, 10))
        elements.append(Paragraph(
            f"Generated by BuildGuard AI v1.0 — {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')}",
            disclaimer_style
        ))

        doc.build(elements)
        return output_path

    @staticmethod
    def generate_csv(deviations: List[Dict], output_path: str) -> str:
        """Generate CSV export of deviations."""
        fieldnames = ['component_id', 'component_type', 'severity', 'deviation_type',
                      'deviation_magnitude', 'planned_x', 'planned_y', 'planned_z',
                      'actual_x', 'actual_y', 'actual_z', 'confidence', 'inspection_status',
                      'description']

        with open(output_path, 'w', newline='', encoding='utf-8') as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction='ignore')
            writer.writeheader()
            for dev in deviations:
                writer.writerow(dev)

        return output_path

    @staticmethod
    def generate_json(project_data: Dict, deviations: List[Dict],
                      analysis_data: Optional[Dict], output_path: str) -> str:
        """Generate JSON export."""
        report = {
            "report_type": "BuildGuard AI Inspection Report",
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "project": project_data,
            "analysis": analysis_data,
            "deviations": deviations,
            "summary": {
                "total_deviations": len(deviations),
                "by_severity": {},
                "by_type": {}
            }
        }

        for dev in deviations:
            sev = dev.get('severity', 'unknown')
            report["summary"]["by_severity"][sev] = report["summary"]["by_severity"].get(sev, 0) + 1
            dtype = dev.get('deviation_type', 'unknown')
            report["summary"]["by_type"][dtype] = report["summary"]["by_type"].get(dtype, 0) + 1

        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(report, f, indent=2, default=str)

        return output_path
