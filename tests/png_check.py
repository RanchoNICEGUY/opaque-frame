"""独立生成合成文件，用标准库还原应用导出的 PNG 并核对像素。"""
import struct
import zlib

SIGNATURE=b'\x89PNG\r\n\x1a\n'

def chunk(tag,body):
    return struct.pack('>I',len(body))+tag+body+struct.pack('>I',zlib.crc32(tag+body))

def color(x,y):
    return ((x+12)%256,(y+32)%256,(x^y)%256)

def source(width=200,height=128):
    """测试图包含可追踪的文本块和透明像素。"""
    header=struct.pack('>IIBBBBB',width,height,8,6,0,0,0)
    raw=bytearray()
    for y in range(height):
        raw.append(0)
        for x in range(width):
            raw.extend((*color(x,y),0 if x<8 else 255))
    return (SIGNATURE+chunk(b'IHDR',header)+chunk(b'tEXt',b'Description\0SOURCE-MARKER-ONLY')+
            chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b''))

def decode(data):
    """独立解析本产品输出的 RGB8、单 IDAT、Sub 过滤 PNG，拒绝潜藏的原图块。"""
    assert data[:8]==SIGNATURE
    pos=8
    blocks=[]
    while pos<len(data):
        length=struct.unpack('>I',data[pos:pos+4])[0]
        tag=data[pos+4:pos+8];raw=data[pos+8:pos+8+length]
        check=data[pos+8+length:pos+12+length]
        assert check==struct.pack('>I',zlib.crc32(tag+raw))
        blocks.append((tag,raw));pos+=length+12
    assert pos==len(data) and [k for k,v in blocks]==[b'IHDR',b'IDAT',b'IEND']
    assert blocks[2][1]==b'' and b'SOURCE-MARKER-ONLY' not in data
    w,h,*mode=struct.unpack('>IIBBBBB',blocks[0][1]);assert mode==[8,2,0,0,0]
    decoder=zlib.decompressobj()
    raw=decoder.decompress(blocks[1][1])+decoder.flush()
    assert decoder.eof and not decoder.unused_data and not decoder.unconsumed_tail
    stride=1+w*3
    assert len(raw)==stride*h
    rows=[]
    for off in range(0,len(raw),stride):
        assert raw[off]==1
        row=bytearray(raw[off+1:off+stride])
        for col in range(3,len(row)):row[col]=(row[col]+row[col-3])&255
        rows.append(bytes(row))
    return w,h,rows

def verify(rows,crop,masks):
    """对导入测试图做独立逐像素期望，不调用浏览器几何或导出代码。"""
    left,top,width,height=crop
    assert len(rows)==height
    covered=0
    for dy,row in enumerate(rows):
        assert len(row)==3*width
        for dx in range(width):
            x=left+dx;y=top+dy
            expected=(255,255,255) if x<8 else color(x,y)
            seen=False
            for (bx,by,bw,bh,rgb) in masks:
                if bx<=x<bx+bw and by<=y<by+bh:expected=rgb;seen=True
            pixel=tuple(row[dx*3:dx*3+3])
            assert expected==pixel,(x,y,pixel,expected)
            covered+=int(seen)
    return covered
