import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type {
  AuditRecord,
  Branch,
  DeliveryRecord,
  InventorySnapshot,
} from '../../domain/entities';
import type { GeneralReportFilter, WordReportPort } from '../../domain/ports';

const NAVY_HEX = '0B1F3A';
const ACCENT_HEX = '2F6FBF';
const LIGHT_BG_HEX = 'F1F5F9';
const BORDER_HEX = 'CBD5E1';

const STANDARD_CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 1, color: BORDER_HEX },
  bottom: { style: BorderStyle.SINGLE, size: 1, color: BORDER_HEX },
  left: { style: BorderStyle.SINGLE, size: 1, color: BORDER_HEX },
  right: { style: BorderStyle.SINGLE, size: 1, color: BORDER_HEX },
};

function createTitleBanner(title: string, subtitle: string): Paragraph[] {
  return [
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: title,
          bold: true,
          size: 32,
          color: NAVY_HEX,
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 240 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: ACCENT_HEX },
      },
      children: [
        new TextRun({
          text: subtitle,
          size: 20,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
  ];
}

function createSectionHeading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 120 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 24,
        color: NAVY_HEX,
        font: 'Calibri',
      }),
    ],
  });
}

function buildDataTable(headers: string[], rows: string[][]): Table {
  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (headerText) =>
        new TableCell({
          borders: STANDARD_CELL_BORDERS,
          shading: { type: ShadingType.CLEAR, fill: NAVY_HEX, color: 'auto' },
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: headerText,
                  bold: true,
                  color: 'FFFFFF',
                  size: 18,
                  font: 'Calibri',
                }),
              ],
            }),
          ],
        })
    ),
  });

  const bodyRows = rows.map(
    (cols, idx) =>
      new TableRow({
        children: cols.map(
          (val) =>
            new TableCell({
              borders: STANDARD_CELL_BORDERS,
              shading:
                idx % 2 === 1
                  ? { type: ShadingType.CLEAR, fill: LIGHT_BG_HEX, color: 'auto' }
                  : undefined,
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: val || '-',
                      size: 18,
                      color: '1E293B',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            })
        ),
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...bodyRows],
  });
}

function createKeyValueTable(pairs: Array<[string, string]>): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: pairs.map(
      ([label, val]) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 32, type: WidthType.PERCENTAGE },
              borders: STANDARD_CELL_BORDERS,
              shading: { type: ShadingType.CLEAR, fill: LIGHT_BG_HEX, color: 'auto' },
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: label, bold: true, size: 19, color: NAVY_HEX, font: 'Calibri' }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 68, type: WidthType.PERCENTAGE },
              borders: STANDARD_CELL_BORDERS,
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: val || '-', size: 19, color: '1E293B', font: 'Calibri' }),
                  ],
                }),
              ],
            }),
          ],
        })
    ),
  });
}

function createSignatureBlock(leftLabel: string, leftName: string, rightLabel: string, rightName: string): Table {
  const noBorder = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorder,
            margins: { top: 360, bottom: 60, left: 120, right: 120 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: '____________________________________', size: 18, font: 'Calibri' }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 60 },
                children: [
                  new TextRun({ text: leftLabel, bold: true, size: 19, color: NAVY_HEX, font: 'Calibri' }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: leftName, size: 18, color: '475569', font: 'Calibri' }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorder,
            margins: { top: 360, bottom: 60, left: 120, right: 120 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: '____________________________________', size: 18, font: 'Calibri' }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 60 },
                children: [
                  new TextRun({ text: rightLabel, bold: true, size: 19, color: NAVY_HEX, font: 'Calibri' }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: rightName, size: 18, color: '475569', font: 'Calibri' }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

async function packDocumentToBytes(doc: Document): Promise<Uint8Array> {
  const blob = await Packer.toBlob(doc);
  const arrayBuffer = await blob.arrayBuffer();
  return new Uint8Array(arrayBuffer);
}

export class DocxReportAdapter implements WordReportPort {
  async generateDeliveryReport(delivery: DeliveryRecord, branch?: Branch): Promise<Uint8Array> {
    const children: Array<Paragraph | Table> = [
      ...createTitleBanner(
        'CONDUCE / CONSTANCIA DE ENTREGA DE MERCANCÍA',
        `Folio: ${delivery.folio}  |  Fecha de Entrega: ${delivery.date}`
      ),
      createSectionHeading('1. Datos de la Sucursal (Banca) y Responsables'),
      createKeyValueTable([
        ['Folio de Entrega', delivery.folio],
        ['Fecha de Entrega', delivery.date],
        ['Banca / Sucursal', `${delivery.branchCode} — ${delivery.branchName}`],
        ['Zona / Ruta', delivery.branchZone],
        ['Dirección', branch?.address || 'Registrada en directorio'],
        ['Teléfono Sucursal', branch?.contactPhone || '-'],
        ['Entregado Por (Almacén)', delivery.deliveredBy],
        ['Recibido Por (Sucursal)', delivery.receivedBy],
      ]),
    ];

    if (delivery.consumableLines.length > 0) {
      children.push(createSectionHeading('2. Mercancías y Consumibles Entregados'));
      children.push(
        buildDataTable(
          ['Código', 'Descripción de Mercancía', 'Unidad', 'Cantidad Entregada'],
          delivery.consumableLines.map((line) => [
            line.itemCode,
            line.itemName,
            line.unit,
            String(line.quantity),
          ])
        )
      );
    }

    if (delivery.equipmentLines.length > 0) {
      children.push(createSectionHeading('3. Equipos / Activos Movilizados'));
      children.push(
        buildDataTable(
          ['Código Activo', 'Equipo', 'Número de Serie', 'Acción', 'Condición'],
          delivery.equipmentLines.map((eq) => [
            eq.assetCode,
            eq.assetName,
            eq.serialNumber,
            eq.action === 'ENTREGA' ? 'ENTREGA EN BANCA' : 'RETIRO A ALMACÉN',
            eq.condition,
          ])
        )
      );
    }

    children.push(createSectionHeading('Observaciones'));
    children.push(
      new Paragraph({
        spacing: { after: 200 },
        children: [
          new TextRun({
            text: delivery.notes || 'Sin observaciones adicionales.',
            size: 19,
            font: 'Calibri',
          }),
        ],
      })
    );

    children.push(
      createSignatureBlock(
        'Entregado Por',
        delivery.deliveredBy,
        'Recibido Conforme en Banca (Firma / Cédula)',
        delivery.receivedBy
      )
    );

    const doc = new Document({
      creator: 'Sistema de Inventario Almacén y Bancas',
      title: `Conduce ${delivery.folio}`,
      sections: [{ children }],
    });

    return packDocumentToBytes(doc);
  }

  async generateAuditReport(audit: AuditRecord, branch?: Branch): Promise<Uint8Array> {
    const locationTitle =
      audit.targetType === 'ALMACEN'
        ? 'ALMACÉN CENTRAL'
        : `${audit.branchCode ?? ''} — ${audit.branchName ?? ''}`;

    const children: Array<Paragraph | Table> = [
      ...createTitleBanner(
        'ACTA DE LEVANTAMIENTO DE INVENTARIO',
        `Folio: ${audit.folio}  |  Fecha del Levantamiento: ${audit.date}`
      ),
      createSectionHeading('1. Información General del Levantamiento'),
      createKeyValueTable([
        ['Folio de Acta', audit.folio],
        ['Fecha del Levantamiento', audit.date],
        ['Tipo de Ubicación', audit.targetType === 'ALMACEN' ? 'Almacén Central' : 'Sucursal / Banca'],
        ['Ubicación Auditada', locationTitle],
        ...(branch
          ? ([
              ['Zona / Dirección', `${branch.zone} — ${branch.address}`],
              ['Fecha Última Entrega Previa', branch.lastDeliveryDate ?? 'Sin entregas previas'],
            ] as Array<[string, string]>)
          : []),
        ['Levantamiento Realizado Por', audit.auditedBy],
        ['En Presencia De', audit.presentPerson],
      ]),
    ];

    if (audit.consumableChecks.length > 0) {
      children.push(createSectionHeading('2. Conteo Físico de Mercancías / Consumibles'));
      children.push(
        buildDataTable(
          ['Código', 'Artículo', 'Unidad', 'Esperado', 'Contado', 'Diferencia', 'Nota'],
          audit.consumableChecks.map((chk) => [
            chk.itemCode,
            chk.itemName,
            chk.unit,
            String(chk.expectedQuantity),
            String(chk.countedQuantity),
            chk.difference > 0 ? `+${chk.difference}` : String(chk.difference),
            chk.note || (chk.applyAdjustment ? 'Ajustado en almacén' : '-'),
          ])
        )
      );
    }

    if (audit.equipmentChecks.length > 0) {
      children.push(createSectionHeading('3. Verificación Física de Equipos y Seriales'));
      children.push(
        buildDataTable(
          ['Código', 'Equipo', 'Serial', 'Estado Previo', 'Estado Verificado', 'En Sitio', 'Nota'],
          audit.equipmentChecks.map((eq) => [
            eq.assetCode,
            eq.assetName,
            eq.serialNumber,
            eq.previousCondition,
            eq.verifiedCondition,
            eq.presentOnSite ? 'SÍ' : 'NO',
            eq.note || '-',
          ])
        )
      );
    }

    children.push(createSectionHeading('Hallazgos y Observaciones Generales'));
    children.push(
      new Paragraph({
        spacing: { after: 200 },
        children: [
          new TextRun({
            text: audit.observations || 'Levantamiento concluido sin observaciones adicionales.',
            size: 19,
            font: 'Calibri',
          }),
        ],
      })
    );

    children.push(
      createSignatureBlock(
        'Auditor / Responsable de Levantamiento',
        audit.auditedBy,
        'Conforme en Sitio',
        audit.presentPerson
      )
    );

    const doc = new Document({
      creator: 'Sistema de Inventario Almacén y Bancas',
      title: `Acta Levantamiento ${audit.folio}`,
      sections: [{ children }],
    });

    return packDocumentToBytes(doc);
  }

  async generateGeneralReport(
    snapshot: InventorySnapshot,
    filter?: GeneralReportFilter
  ): Promise<Uint8Array> {
    const reportTitle =
      filter?.title?.trim() || 'REPORTE GENERAL DE INVENTARIO — ALMACÉN Y BANCAS';
    const zoneFilter = filter?.zone?.trim().toLowerCase() ?? '';
    const fromDate = filter?.fromDate?.trim() ?? '';
    const toDate = filter?.toDate?.trim() ?? '';

    const inDateRange = (date: string): boolean => {
      if (fromDate && date < fromDate) return false;
      if (toDate && date > toDate) return false;
      return true;
    };

    const filteredBranches = snapshot.branches.filter((b) =>
      zoneFilter ? b.zone.toLowerCase() === zoneFilter : true
    );
    const filteredBranchIds = new Set(filteredBranches.map((b) => b.id));

    const filteredDeliveries = snapshot.deliveries.filter(
      (d) => inDateRange(d.date) && (!zoneFilter || filteredBranchIds.has(d.branchId))
    );
    const filteredAudits = snapshot.audits.filter(
      (a) =>
        inDateRange(a.date) &&
        (!zoneFilter || a.targetType === 'ALMACEN' || (a.branchId && filteredBranchIds.has(a.branchId)))
    );

    const branchById = new Map(snapshot.branches.map((b) => [b.id, b]));
    const eqCountByBranch = new Map<string, number>();
    for (const eq of snapshot.equipments) {
      if (eq.locationType === 'BANCA' && eq.branchId) {
        eqCountByBranch.set(eq.branchId, (eqCountByBranch.get(eq.branchId) ?? 0) + 1);
      }
    }

    const activeBranches = filteredBranches.filter((b) => b.isActive);
    const auditedBranches = activeBranches.filter((b) => b.lastAuditDate !== null);
    const lowStockItems = snapshot.consumables.filter((c) => c.warehouseStock <= c.minStock);

    const subtitleParts = [
      `Corte: ${snapshot.updatedAt.slice(0, 10)}`,
      zoneFilter ? `Zona: ${filter?.zone}` : 'Todas las Zonas',
      fromDate || toDate ? `Período: ${fromDate || 'Inicio'} a ${toDate || 'Actual'}` : 'Historial Completo',
    ];

    const children: Array<Paragraph | Table> = [
      ...createTitleBanner(reportTitle, subtitleParts.join('  |  ')),
      createSectionHeading('1. Resumen Ejecutivo General'),
      createKeyValueTable([
        ['Almacén Central', snapshot.warehouse.name],
        [
          'Fecha Último Levantamiento en Almacén',
          snapshot.warehouse.lastAuditDate ?? 'Pendiente',
        ],
        ['Fecha Última Entrada a Almacén', snapshot.warehouse.lastEntryDate ?? 'Sin registros'],
        ['Total de Bancas en Reporte', `${filteredBranches.length} (${activeBranches.length} activas)`],
        [
          'Cobertura de Levantamientos en Bancas',
          `${auditedBranches.length} auditadas / ${activeBranches.length - auditedBranches.length} pendientes`,
        ],
        [
          'Consumibles en Almacén',
          `${snapshot.consumables.length} tipos (${lowStockItems.length} en alerta de stock bajo)`,
        ],
        [
          'Equipos / Activos Registrados',
          `${snapshot.equipments.length} total (${snapshot.equipments.filter((e) => e.locationType === 'ALMACEN').length} en almacén, ${snapshot.equipments.filter((e) => e.locationType === 'BANCA').length} en bancas)`,
        ],
        ['Entregas en el Período', String(filteredDeliveries.length)],
        ['Levantamientos en el Período', String(filteredAudits.length)],
      ]),

      createSectionHeading('2. Inventario Actual del Almacén Central (Consumibles)'),
      buildDataTable(
        ['Código', 'Artículo / Mercancía', 'Categoría', 'Unidad', 'Stock Actual', 'Mínimo', 'Estado'],
        snapshot.consumables.map((c) => [
          c.code,
          c.name,
          c.category,
          c.unit,
          String(c.warehouseStock),
          String(c.minStock),
          c.warehouseStock === 0
            ? 'AGOTADO'
            : c.warehouseStock <= c.minStock
              ? 'STOCK BAJO'
              : 'OK',
        ])
      ),

      createSectionHeading('3. Inventario de Equipos y Activos con Serial'),
      buildDataTable(
        ['Código', 'Equipo', 'Serial', 'Condición', 'Ubicación Actual', 'Asignado / Verificado'],
        snapshot.equipments.length > 0
          ? snapshot.equipments.map((eq) => {
              const br = eq.branchId ? branchById.get(eq.branchId) : undefined;
              return [
                eq.assetCode,
                `${eq.name}${eq.brandModel ? ` (${eq.brandModel})` : ''}`,
                eq.serialNumber,
                eq.condition,
                eq.locationType === 'ALMACEN'
                  ? 'Almacén Central'
                  : `${br?.code ?? ''} ${br?.name ?? ''}`,
                eq.lastVerifiedDate ?? eq.assignedDate ?? '-',
              ];
            })
          : [['-', 'Sin equipos registrados', '-', '-', '-', '-']]
      ),

      createSectionHeading(`4. Estado e Historial por Banca (${filteredBranches.length} Sucursales)`),
      buildDataTable(
        ['Código', 'Banca / Sucursal', 'Zona', 'Última Entrega', 'Último Levantamiento', 'Equipos'],
        filteredBranches.length > 0
          ? filteredBranches.map((b) => [
              b.code,
              b.name,
              b.zone,
              b.lastDeliveryDate ?? 'Sin entregas',
              b.lastAuditDate ?? 'Pendiente',
              String(eqCountByBranch.get(b.id) ?? 0),
            ])
          : [['-', 'Sin bancas para el filtro indicado', '-', '-', '-', '0']]
      ),

      createSectionHeading('5. Registro de Entregas de Mercancía (Con Fechas)'),
      buildDataTable(
        ['Folio', 'Fecha', 'Banca', 'Detalle Entregado', 'Entregado / Recibido'],
        filteredDeliveries.length > 0
          ? filteredDeliveries.map((d) => {
              const itemsSummary = [
                ...d.consumableLines.map((c) => `${c.quantity} ${c.unit} ${c.itemName}`),
                ...d.equipmentLines.map((e) => `${e.action}: ${e.assetName} (${e.serialNumber})`),
              ].join('; ');
              return [
                d.folio,
                d.date,
                `${d.branchCode} - ${d.branchName}`,
                itemsSummary || '-',
                `${d.deliveredBy} -> ${d.receivedBy}`,
              ];
            })
          : [['-', '-', '-', 'Sin entregas registradas en el período', '-']]
      ),

      createSectionHeading('6. Registro de Levantamientos en Sucursales y Almacén (Con Fechas)'),
      buildDataTable(
        ['Folio', 'Fecha', 'Ubicación', 'Resumen de Verificación', 'Auditor'],
        filteredAudits.length > 0
          ? filteredAudits.map((a) => {
              const loc =
                a.targetType === 'ALMACEN'
                  ? 'ALMACÉN CENTRAL'
                  : `${a.branchCode ?? ''} - ${a.branchName ?? ''}`;
              const summary = [
                `${a.consumableChecks.length} consumibles verificados`,
                `${a.equipmentChecks.length} equipos revisados`,
                a.observations ? `Obs: ${a.observations}` : '',
              ]
                .filter(Boolean)
                .join(' | ');
              return [a.folio, a.date, loc, summary, a.auditedBy];
            })
          : [['-', '-', '-', 'Sin levantamientos registrados en el período', '-']]
      ),
    ];

    const doc = new Document({
      creator: 'Sistema de Inventario Almacén y Bancas',
      title: reportTitle,
      sections: [{ children }],
    });

    return packDocumentToBytes(doc);
  }
}
