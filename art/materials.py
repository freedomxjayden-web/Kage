def textile(m):
 tree=m.node_tree
 shader=tree.nodes.get('Principled BSDF')
 def node(kind,x,y):
  n=tree.nodes.new('ShaderNode'+kind);n.location=(x,y);return n
 def texture(key,y):
  n=node('TexImage',-1160,y)
  f=str(ART/'source'/(key+'.png'))
  n.image=bpy.data.images.load(f,check_existing=True)
  if key!='dye':n.image.colorspace_settings.name='Non-Color'
  n.image.pack()
  return n.outputs[0]
 link=tree.links.new
 vc=next(n for n in tree.nodes if n.type=='VERTEX_COLOR')
 vc.location=(-770,590)
 multiply=node('MixRGB',-410,410);multiply.blend_type='MULTIPLY';multiply.inputs[0].default_value=1
 link(texture('dye',480),multiply.inputs[1]);link(vc.outputs[0],multiply.inputs[2]);link(multiply.outputs[0],shader.inputs['Base Color'])
 normal=node('NormalMap',-310,-340);normal.inputs['Strength'].default_value=.58
 link(texture('normal',-360),normal.inputs['Color']);link(normal.outputs[0],shader.inputs['Normal'])
 packed=texture('orm',68)
 separate=node('SeparateColor',-680,80);link(packed,separate.inputs[0])
 link(separate.outputs[1],shader.inputs['Roughness'])
 group=bpy.data.node_groups.get('glTF Material Output')
 if not group:
  group=bpy.data.node_groups.new('glTF Material Output','ShaderNodeTree')
  group.interface.new_socket(name='Occlusion',in_out='INPUT',socket_type='NodeSocketFloat')
 output=tree.nodes.new('ShaderNodeGroup');output.node_tree=group;output.location=(-320,66)
 link(separate.outputs[0],output.inputs[0])
