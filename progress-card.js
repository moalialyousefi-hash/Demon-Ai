const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
} = require('discord.js');
const { createCanvas } = require('@napi-rs/canvas');

function buildProgressCard({ title, platform, method, percent, status, cancelId = 'cancel_task_btn' }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const canvas = createCanvas(580, 42);
  const ctx = canvas.getContext('2d');
  const x = 4, y = 4, w = 572, h = 34, radius = 7;
  const innerX = x + 7, innerY = y + 7, innerW = w - 14, innerH = h - 14;
  ctx.fillStyle = '#202428';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  const fillW = innerW * clamped / 100;
  if (fillW > 0) {
    ctx.fillStyle = '#00b96b';
    ctx.beginPath();
    ctx.roundRect(innerX, innerY, fillW, innerH, 3);
    ctx.fill();
  }
  ctx.strokeStyle = '#00c875';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 2, w - 4, h - 4, radius - 1);
  ctx.stroke();
  const progressImage = canvas.toBuffer('image/png');

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ${title}`)
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(cancelId)
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Secondary)
      )
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `> • **Platform:** ${platform}\\n` +
        `> • **Method:** ${method}`
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`**Progress: ${clamped}%**`)
    )
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL('attachment://demon-progress.png')
      )
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`> • **Status:** ${status}`)
    );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
    files: [{ attachment: progressImage, name: 'demon-progress.png' }],
  };
}

module.exports = { buildProgressCard };
