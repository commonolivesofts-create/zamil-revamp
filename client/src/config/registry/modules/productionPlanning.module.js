import { defineModule } from '../defineModule.js'

export default defineModule({
  code: 'PRODUCTION_PLANNING',
  name: 'Production & Planning',
  description: 'Material disposal and recycling requests.',
  displayOrder: 0,
  resources: [
    {
      code: 'MATERIAL_DISPOSAL',
      name: 'Material Disposal Form',
      actions: ['VIEW', 'CREATE', 'UPDATE'],
      navigation: [
        {
          id: 'material-disposal',
          path: '/production-planning/material-disposal',
          title: 'Material disposal request',
          icon: 'package',
          group: 'production-planning',
          order: 100,
        },
        {
          id: 'material-disposal-report',
          path: '/production-planning/material-disposal/report',
          title: 'Material disposal report',
          icon: 'chart-column',
          group: 'production-planning',
          order: 110,
          hidden: true,
        },
        {
          id: 'material-disposal-record',
          path: '/production-planning/material-disposal/:headerId',
          title: 'Material disposal request',
          icon: 'package',
          group: 'production-planning',
          order: 120,
          hidden: true,
        },
      ],
    },
    {
      code: 'MATERIAL_RECYCLE',
      name: 'Material Recycle (Re-grind) Form',
      actions: ['VIEW', 'CREATE', 'UPDATE'],
      navigation: [
        {
          id: 'material-recycle',
          path: '/production-planning/material-recycle',
          title: 'Material recycle request',
          icon: 'recycle',
          group: 'production-planning',
          order: 200,
        },
        {
          id: 'material-recycle-report',
          path: '/production-planning/material-recycle/report',
          title: 'Material recycle report',
          icon: 'chart-column',
          group: 'production-planning',
          order: 210,
          hidden: true,
        },
        {
          id: 'material-recycle-record',
          path: '/production-planning/material-recycle/:headerId',
          title: 'Material recycle request',
          icon: 'recycle',
          group: 'production-planning',
          order: 220,
          hidden: true,
        },
      ],
    },
  ],
})
